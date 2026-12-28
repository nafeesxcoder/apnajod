import { AppState, Linking, Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

import { callApi } from "../../api/callApi";
import { chatApi } from "../../api/chatApi";
import { pushApi } from "../../api/pushApi";
import { ringtone } from "../../features/chat/ringtones/ringtone";
import { RINGTONES } from "../../features/chat/ringtones/ringtoneList";
import { incomingCallOver, showIncomingCall } from "../../features/chat/incomingCallBus";
import { callRinger } from "../../../modules/call-ringer";
import type { ChatMessage } from "../../storage";
import { pushTarget, type PushTargets } from "./pushTarget";

export { pushTarget, type PushTargets } from "./pushTarget";

// A notification that arrives while the app is open still shows at the top.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let savedToken: string | null = null;
/** The launch link already dealt with: signing in again (a renewed token) must not run an old call's link again. */
let launchLinkDone: string | null = null;

/**
 * The call notification (or the full screen) opens the app on the call:
 * apnajoda://incoming-call?action=ring|accept|decline&callId=...&callerId=...&callerName=...&mode=...
 */
function parseCallUrl(url: string | null): { action: string; callId: string; callerId: string; callerName: string; mode: string } | null {
  if (!url) return null;
  const match = url.match(/^apnajoda:\/\/incoming-call\?(.*)$/);
  if (!match) return null;
  const values: Record<string, string> = {};
  for (const pair of (match[1] ?? "").split("&")) {
    const at = pair.indexOf("=");
    const key = at < 0 ? pair : pair.slice(0, at);
    const value = at < 0 ? "" : pair.slice(at + 1);
    values[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, " "));
  }
  return {
    action: values.action ?? "",
    callId: values.callId ?? "",
    callerId: values.callerId ?? "",
    callerName: values.callerName ?? "",
    mode: values.mode ?? "audio",
  };
}

/** The call ringtone to tell the server: one of ours (a phone's own file is not a channel, so none). */
function ringtoneForCalls(): string | null {
  return ringtone.selected === "custom" ? null : ringtone.selected;
}

/** A build that shows chat pushes itself (Reply box) asks the server for them as data only. */
function hasReplyBox(): boolean {
  return callRinger?.supportsChatReply?.() === true;
}

/**
 * Asks once for permission, sends this phone's push token to the server,
 * and opens the right chat or post when a notification is tapped (also
 * when the tap is what started the app). Returns a stop function.
 */
export function startNativePush(accessToken: string, targets: PushTargets): () => void {
  let live = true;
  // Choosing another ringtone: the server learns it at once, so the next call rings with it.
  const unsubscribeRingtone = ringtone.subscribe(() => {
    if (savedToken) void pushApi.saveDeviceToken(accessToken, savedToken, Platform.OS, ringtoneForCalls(), hasReplyBox()).catch(() => undefined);
  });
  // The call notification opens the app on its own call screen: tapping it (or the full
  // screen) shows the call here, Accept picks it up at once, Decline turns it down.
  // A link that opened the app is shown only while its call is still ringing. Android
  // hands the app its launch link again on every relaunch, so an old call (answered,
  // turned down, cut, or long past) must not come back as a card.
  // Null when the server could not be asked: the app's own check shows the call once it can.
  const stillRinging = async (callId: string, fromLaunch: boolean): Promise<boolean | null> => {
    try {
      const { status } = await callApi.getStatus(accessToken, callId);
      if (status !== "ringing") return false;
      if (!fromLaunch) return true;
      const incoming = await callApi.getIncoming(accessToken);
      return incoming?.id === callId;
    } catch {
      return null;
    }
  };
  const onCallUrl = (url: string | null, fromLaunch = false) => {
    const call = parseCallUrl(url);
    if (!call || !call.callId) return;
    if (fromLaunch && url === launchLinkDone) return;
    if (call.action === "decline") {
      if (fromLaunch) launchLinkDone = url;
      callRinger?.stopRing();
      callRinger?.releaseLockScreen?.();
      void callApi.respond(accessToken, call.callId, false).catch(() => undefined);
      return;
    }
    void stillRinging(call.callId, fromLaunch).then((ringing) => {
      if (fromLaunch && ringing !== null) launchLinkDone = url;
      if (ringing === false) incomingCallOver();
      if (!ringing) return;
      showIncomingCall({
        callId: call.callId,
        callerId: call.callerId,
        callerName: call.callerName,
        mode: call.mode === "video" ? "video" : "audio",
        autoAccept: call.action === "accept",
      });
    });
  };
  const linkSub = Linking.addEventListener("url", ({ url }) => onCallUrl(url));
  void Linking.getInitialURL().then((url) => onCallUrl(url, true)).catch(() => undefined);
  const open = (data: unknown) => {
    const target = pushTarget(data);
    if (target.chat) targets.onOpenChat(target.chat);
    else if (target.post) targets.onOpenPost(target.post);
    else if (target.story) targets.onOpenStory?.(target.story);
    else if (target.ludo) targets.onOpenLudo?.(target.ludo);
  };

  void (async () => {
    try {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "Messages and activity",
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 200, 250],
          lightColor: "#B81C3C",
        });
        // The old "calls" channel kept the default sound from before, and Android never
        // changes a channel's sound once made. Remove it, and ring on a new channel.
        await Notifications.deleteNotificationChannelAsync("calls").catch(() => undefined);
        // A call rings on its own channel, loud, with the ringtone (not the notification
        // sound) and the buzz.
        await Notifications.setNotificationChannelAsync("incoming_calls", {
          name: "Incoming calls",
          importance: Notifications.AndroidImportance.MAX,
          sound: "classic",
          audioAttributes: {
            usage: Notifications.AndroidAudioUsage.NOTIFICATION_RINGTONE,
            contentType: Notifications.AndroidAudioContentType.SONIFICATION,
          },
          vibrationPattern: [0, 400, 200, 400],
          lightColor: "#B81C3C",
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
        // One channel per call ringtone, so a call rings with the one this phone chose.
        for (const r of RINGTONES) {
          await Notifications.setNotificationChannelAsync(`incoming_calls_${r.key}`, {
            name: `Calls (${r.name})`,
            importance: Notifications.AndroidImportance.MAX,
            sound: r.key,
            audioAttributes: {
              usage: Notifications.AndroidAudioUsage.NOTIFICATION_RINGTONE,
              contentType: Notifications.AndroidAudioContentType.SONIFICATION,
            },
            vibrationPattern: [0, 400, 200, 400],
            lightColor: "#B81C3C",
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          });
        }
        // A chat set to Silent: shows like any other, without a sound.
        await Notifications.setNotificationChannelAsync("quiet", {
          name: "Quiet chats",
          importance: Notifications.AndroidImportance.DEFAULT,
          sound: null,
          vibrationPattern: [0],
          enableVibrate: false,
        });
      }
      // The buttons on an incoming call's notification (Accept, Decline, Reply).
      await Notifications.setNotificationCategoryAsync("incoming_call", [
        { identifier: "accept", buttonTitle: "Accept", options: { opensAppToForeground: true } },
        { identifier: "decline", buttonTitle: "Decline", options: { opensAppToForeground: false, isDestructive: true } },
        {
          identifier: "reply",
          buttonTitle: "Reply",
          textInput: { submitButtonTitle: "Send", placeholder: "Type a reply" },
          options: { opensAppToForeground: false },
        },
      ]).catch(() => undefined);
      // A chat message's notification gets a Reply box, like WhatsApp: the reply is
      // sent from the notification, without opening the chat.
      await Notifications.setNotificationCategoryAsync(CHAT_CATEGORY, [
        {
          identifier: "reply",
          buttonTitle: "Reply",
          textInput: { submitButtonTitle: "Send", placeholder: "Type a reply" },
          options: { opensAppToForeground: false },
        },
      ]).catch(() => undefined);
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
      if (status !== "granted" || !live) return;
      const projectId =
        (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
        (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
      const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
      if (!live) return;
      savedToken = token;
      await ringtone.load();
      await pushApi.saveDeviceToken(accessToken, token, Platform.OS, ringtoneForCalls(), hasReplyBox());
    } catch {
      // Notifications are optional; nothing else should stop because of them.
    }
  })();

  // A call notification: Accept or a tap opens the call screen (Accept picks
  // up at once); Decline and Reply turn the call down, Reply with a message.
  const handleResponse = (response: Notifications.NotificationResponse) => {
    const content = response.notification.request.content;
    const data = (content.data ?? {}) as Record<string, unknown>;
    if (data.type !== "incoming_call") {
      if (response.actionIdentifier === "reply") {
        sendNotificationReply(accessToken, response);
        return;
      }
      open(data);
      return;
    }
    const callId = String(data.callId ?? "");
    const callerId = String(data.callerId ?? "");
    if (!callId) return;
    const action = response.actionIdentifier;
    if (action === "decline" || action === "reply") {
      void callApi.respond(accessToken, callId, false).catch(() => undefined);
      const text = (response as { userText?: string }).userText?.trim();
      if (action === "reply" && text && callerId) {
        const message: ChatMessage = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: "text",
          text,
          createdAt: Date.now(),
          status: "sent",
        };
        void chatApi.sendMessage(accessToken, callerId, message).catch(() => undefined);
      }
      return;
    }
    showIncomingCall({
      callId,
      callerId,
      callerName: String(data.callerName || content.title || "Someone"),
      mode: data.mode === "video" ? "video" : "audio",
      autoAccept: action === "accept",
    });
  };

  const tapped = Notifications.addNotificationResponseReceivedListener(handleResponse);
  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      if (live && response) handleResponse(response);
    })
    .catch(() => undefined);

  return () => {
    live = false;
    unsubscribeRingtone();
    linkSub.remove();
    tapped.remove();
  };
}

const CHAT_CATEGORY = "chat_message";
/** Replies already sent, so the same notification answer is never sent twice (it is replayed at start). */
const sentReplies = new Set<string>();

/** The text typed in a chat notification's Reply box goes to that chat, and the notification closes. */
export function sendNotificationReply(accessToken: string, response: Notifications.NotificationResponse): void {
  const request = response.notification.request;
  const data = (request.content.data ?? {}) as Record<string, unknown>;
  const peerId = String(data.conversationId ?? "");
  const text = (response as { userText?: string }).userText?.trim();
  const key = `${request.identifier}:${text}`;
  if (!peerId || !text || sentReplies.has(key)) return;
  sentReplies.add(key);
  const message: ChatMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: "text",
    text,
    createdAt: Date.now(),
    status: "sent",
  };
  void chatApi.sendMessage(accessToken, peerId, message).catch(() => undefined);
  void Notifications.dismissNotificationAsync(request.identifier).catch(() => undefined);
}

/** Closes the notifications on show for one chat. */
async function closeChatNotifications(peerId: string): Promise<void> {
  const shown = await Notifications.getPresentedNotificationsAsync();
  const ofChat = shown.filter(
    ({ request }) => (request.content.data as Record<string, unknown> | null | undefined)?.conversationId === peerId,
  );
  await Promise.all(ofChat.map(({ request }) => Notifications.dismissNotificationAsync(request.identifier)));
}

/**
 * While a chat is open its messages are being read, so their notifications close: when it
 * opens, and when the app comes back to it. Returns a stop function.
 */
export function clearChatNotifications(peerId: string): () => void {
  const clear = () => void closeChatNotifications(peerId).catch(() => undefined);
  if (AppState.currentState === "active") clear();
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") clear();
  });
  return () => sub.remove();
}

/** On sign-out: this phone stops getting that account's notifications. */
export async function forgetNativePush(accessToken: string): Promise<void> {
  if (!savedToken) return;
  const token = savedToken;
  savedToken = null;
  await pushApi.removeDeviceToken(accessToken, token).catch(() => undefined);
}
