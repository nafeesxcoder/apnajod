import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pushTarget } from "./nativePush";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");
const native = read("nativePush.native.ts");
const app = read("../MilaanApp.tsx");
const config = read("../../../app.config.ts");
const appJson = JSON.parse(read("../../../app.json")).expo;

describe("notifications in the phone app", () => {
  it("opens the chat or post a tapped notification is about", () => {
    expect(pushTarget({ conversationId: "u1", postId: "p1" })).toEqual({ chat: "u1" });
    expect(pushTarget({ postId: "p1" })).toEqual({ post: "p1" });
    expect(pushTarget(null)).toEqual({});
    expect(native).toContain("Notifications.getLastNotificationResponseAsync()");
  });

  it("asks for permission, then sends the phone's Expo token to the server", () => {
    expect(native).toContain("await Notifications.requestPermissionsAsync()");
    expect(native).toContain("await pushApi.saveDeviceToken(accessToken, token, Platform.OS, ringtoneForCalls(), hasReplyBox());");
    expect(native).toContain("incoming_calls_${r.key}");
  });

  it("starts with the session and lets go of the phone on sign-out", () => {
    expect(app).toContain("return startNativePush(accessToken, {");
    expect(app).toContain("if (accessToken) await forgetNativePush(accessToken);");
  });

  it("builds with Firebase from EAS, never from git", () => {
    expect(config).toContain("process.env.GOOGLE_SERVICES_JSON ||");
    expect(read("../../../.gitignore")).toContain("google-services.json");
    expect(JSON.stringify(appJson.plugins)).toContain("expo-notifications");
  });
});

describe("chat", () => {
  it("shows the time under a big emoji in grey (it has no bubble)", () => {
    // A festival wish card has no bubble either.
    expect(read("../../features/chat/ChatFeature.tsx")).toContain('mine && !emojiOnly && !isJustEmoji && message.type !== "festival"');
  });
});

describe("story notifications", () => {
  it("open the stories of the person they are about", () => {
    expect(pushTarget({ storyUserId: "u9" })).toEqual({ story: "u9" });
  });
});

describe("replying from a chat notification", () => {
  const src = native;

  it("gives chat notifications a Reply box that does not open the app", () => {
    const at = src.indexOf("setNotificationCategoryAsync(CHAT_CATEGORY");
    expect(at).toBeGreaterThan(0);
    const block = src.slice(at, at + 400);
    expect(block).toContain('identifier: "reply"');
    expect(block).toContain("textInput");
    expect(block).toContain("opensAppToForeground: false");
    expect(src).toContain('const CHAT_CATEGORY = "chat_message";');
  });

  it("sends the typed reply to that chat once and closes the notification", () => {
    const fn = src.slice(src.indexOf("export function sendNotificationReply"));
    expect(fn).toContain("data.conversationId");
    expect(fn).toContain("chatApi.sendMessage(accessToken, peerId, message)");
    expect(fn).toContain("sentReplies.has(key)");
    expect(fn).toContain("dismissNotificationAsync(request.identifier)");
  });

  it("a reply from a chat notification is sent, not opened", () => {
    const handler = src.slice(src.indexOf("const handleResponse"));
    const replyAt = handler.indexOf("sendNotificationReply(accessToken, response)");
    expect(replyAt).toBeGreaterThan(0);
    expect(replyAt).toBeLessThan(handler.indexOf("open(data)"));
  });
});

describe("chat pushes with a Reply box on Android (v24+)", () => {
  const service = read("../../../plugins/callScreen/CallMessagingService.kt");
  const module = read("../../../modules/call-ringer/android/src/main/java/expo/modules/callringer/CallRingerModule.kt");

  it("the messaging service hands a data-only chat push to Expo with its title, text and category", () => {
    expect(service).toContain("super.onMessageReceived(chatMessage(remoteMessage) ?: remoteMessage)");
    const fn = service.slice(service.indexOf("private fun chatMessage"));
    expect(fn).toContain('fields["categoryId"] != "chat_message"');
    expect(fn).toContain('listOf("title", "message", "categoryId", "channelId")');
    expect(fn).toContain("RemoteMessage(extras)");
  });

  it("only a build that can show the box asks for data-only chat pushes", () => {
    expect(module).toContain('Function("supportsChatReply")');
    expect(native).toContain("callRinger?.supportsChatReply?.() === true");
    expect(native).toContain("saveDeviceToken(accessToken, token, Platform.OS, ringtoneForCalls(), hasReplyBox())");
  });

  it("choosing another ringtone keeps the Reply box", () => {
    expect(native).toContain("saveDeviceToken(accessToken, savedToken, Platform.OS, ringtoneForCalls(), hasReplyBox())");
  });

  it("answering or opening a chat closes all of its notifications", () => {
    const receiver = read("../../../plugins/callScreen/ChatReplyReceiver.kt");
    // Looked up before the send, so a message arriving meanwhile is not closed unseen.
    expect(receiver.indexOf("val sameChat = othersOfChat(")).toBeLessThan(receiver.indexOf("if (send(url, key, id, text))"));
    expect(receiver).toContain("sameChat.forEach");
    expect(native).toContain("conversationId === peerId");
    expect(app).toContain("return clearChatNotifications(conversationIdFor(conversationPartner));");
  });

  it("the reply is sent by the phone itself, so it works with the app closed", () => {
    const receiver = read("../../../plugins/callScreen/ChatReplyReceiver.kt");
    expect(receiver).toContain("class ChatReplyReceiver : NotificationsService()");
    expect(receiver).toContain('optString("replyKey")');
    // Sent here or handed to the app, never both.
    expect(receiver).toMatch(/super\.onReceiveNotificationResponse\(context, intent\)\n\s*return/);
    expect(receiver).toContain("showNotSent(context, identifier, content.title, text)");
    // Android 15+ closes an answered notification only after it was posted anew.
    expect(receiver).toMatch(/notify\(identifier, EXPO_ID, answered\)[\s\S]*cancel\(identifier, EXPO_ID\)/);
    // No answer in time: asked again with the same id, which the server never sends twice.
    expect(receiver).toContain("if (status in 400..499) return false");
    const plugin = read("../../../plugins/withCallScreen.js");
    expect(plugin).toContain('"android:name": ".ChatReplyReceiver", "android:exported": "false"');
    expect(plugin).toContain('"android:priority": "1"');
  });
});
