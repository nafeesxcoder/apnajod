import { useEffect, useRef, useState } from "react";
import { AppState, Animated, BackHandler, Easing, PanResponder, Platform, Pressable, Text, Vibration, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Modal } from "../../components/BackModal";
import { callApi } from "../../api/callApi";
import { chatApi } from "../../api/chatApi";
import { getChatSocket } from "../../api/chatSocket";
import { matchFromSocialUser } from "../../domain/socialMatch";
import { fonts } from "../../theme";
import type { ChatMessage } from "../../storage";
import { callSession, useCallSession } from "./callSession";
import { onIncomingCallOver, onShowIncomingCall, setIncomingCallShowing } from "./incomingCallBus";
import { ringtone } from "./ringtones/ringtone";
import { callRinger } from "../../../modules/call-ringer";

type Incoming = {
  id: string;
  callerId: string;
  callerName: string;
  mode: "audio" | "video";
};

const REPLIES = [
  "I'm busy right now, I'll call you back.",
  "I'll call you in a little while.",
  "I can't talk now. Please message me.",
  "Call me later, please.",
];

const ACCEPT_GREEN = "#1FA971";
const DECLINE_RED = "#E5484D";
const SWIPE_UP_PX = 70;
/** The button follows the finger only this far up, so it never flies to the top of the screen. */
const SWIPE_MAX_DRAG_PX = 90;

/**
 * One call button. The button itself pops up and down. Accept and Decline
 * can also be swiped up (past SWIPE_UP_PX) to do the same as a tap.
 */
function CallButton({
  icon,
  label,
  color,
  hangUp,
  onPress,
  onSwipeUp,
  delay = 0,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  hangUp?: boolean;
  onPress: () => void;
  onSwipeUp?: () => void;
  /** Ms before this button starts bobbing, so the three rise one after another like a wave. */
  delay?: number;
}) {
  const swipe = !!onSwipeUp;
  const drag = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const swipeUpRef = useRef(onSwipeUp);

  useEffect(() => {
    swipeUpRef.current = onSwipeUp;
  }, [onSwipeUp]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    const wave = Animated.sequence([Animated.delay(delay), loop]);
    wave.start();
    return () => wave.stop();
  }, [bob, delay]);

  const pressRef = useRef(onPress);
  useEffect(() => {
    pressRef.current = onPress;
  }, [onPress]);

  // Accept and Decline: one PanResponder owns the whole touch, so a tap and a swipe up never fight over it.
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => {
        drag.setValue(Math.max(-SWIPE_MAX_DRAG_PX, Math.min(0, gesture.dy)));
      },
      onPanResponderRelease: (_event, gesture) => {
        if (-gesture.dy >= SWIPE_UP_PX) {
          swipeUpRef.current?.();
          return;
        }
        Animated.spring(drag, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
        if (Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12) pressRef.current();
      },
      onPanResponderTerminate: () => {
        Animated.spring(drag, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
      },
    }),
  );

  const face = (
    <>
      <Animated.View style={{ transform: [{ translateY: drag }] }}>
        <Animated.View
          style={{
            width: 74,
            height: 74,
            borderRadius: 37,
            backgroundColor: color,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }],
          }}
        >
          <Ionicons name={icon} size={30} color="#FFFFFF" style={hangUp ? { transform: [{ rotate: "135deg" }] } : undefined} />
        </Animated.View>
      </Animated.View>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: "#FFFFFF" }}>{label}</Text>
    </>
  );

  if (swipe) {
    return (
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ alignItems: "center", gap: 8 }}
        {...pan.panHandlers}
      >
        {face}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ alignItems: "center", gap: 8 }}>
      {face}
    </Pressable>
  );
}

/**
 * A call while the phone is open: a floating card at the top, like a normal call. Accept or
 * Decline right there, or Android back to put it away. It rings until it is answered.
 */
function IncomingBanner({
  callerName,
  mode,
  top,
  onAccept,
  onDecline,
}: {
  callerName: string;
  mode: "audio" | "video";
  top: number;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const slide = useRef(new Animated.Value(-120)).current;

  useEffect(() => {
    Animated.spring(slide, { toValue: 0, bounciness: 6, useNativeDriver: true }).start();
  }, [slide]);

  const initial = callerName.charAt(0).toUpperCase();
  return (
    <Animated.View
      accessibilityRole="alert"
      style={{
        position: "absolute",
        top,
        left: 12,
        right: 12,
        zIndex: 999,
        elevation: 12,
        transform: [{ translateY: slide }],
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        borderRadius: 24,
        backgroundColor: "#1E1B4B",
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          backgroundColor: "rgba(255,255,255,0.18)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontFamily: fonts.display, fontSize: 24, color: "#FFFFFF" }}>{initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: "#FFFFFF" }}>
          {callerName}
        </Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: "#FBE3EE" }}>Incoming {mode} call</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Decline"
        onPress={onDecline}
        style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: DECLINE_RED, alignItems: "center", justifyContent: "center" }}
      >
        <Ionicons name="call" size={24} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Accept"
        onPress={onAccept}
        style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: ACCEPT_GREEN, alignItems: "center", justifyContent: "center" }}
      >
        <Ionicons name={mode === "video" ? "videocam" : "call"} size={24} color="#FFFFFF" />
      </Pressable>
    </Animated.View>
  );
}

/**
 * An incoming call, wherever you are in the app. With the phone locked it takes the
 * whole screen (Reply, Decline, Accept); with the phone open it is a floating card like
 * a normal call. Opening it from the call notification (or tapping Accept there) goes
 * through the same place.
 */
export function IncomingCallHost({ accessToken }: { accessToken: string }) {
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  // Back put the call away: it stays away (the call keeps ringing in its notification) until that notification is tapped again.
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  // The call that opened from a notification while the phone was locked: it takes the whole screen.
  const [fullScreenId, setFullScreenId] = useState<string | null>(null);
  // Calls answered or turned down here: never shown again, even while the server still reports them for a moment.
  const handledRef = useRef(new Set<string>());
  // Set only for the call a notification said to accept. Tied to that call's id, so a stale notification can't accept a later call.
  const autoAcceptCallIdRef = useRef<string | null>(null);
  const acceptRef = useRef<() => void>(() => undefined);
  const session = useCallSession();
  const insets = useSafeAreaInsets();
  const busy = !!session.mode;
  const incomingId = incoming?.id ?? null;

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    const check = () => {
      void callApi
        .getIncoming(accessToken)
        .then((call) => {
          if (!active) return;
          if (!call || handledRef.current.has(call.id)) {
            setIncoming(null);
            return;
          }
          // The app is open: a call that comes in now takes the whole screen, like a call on the phone.
          if (AppState.currentState === "active") setFullScreenId(call.id);
          setIncoming((current) =>
            current?.id === call.id
              ? current
              : {
                  id: call.id,
                  callerId: call.callerId,
                  callerName: call.callerName,
                  mode: call.mode,
                },
          );
        })
        .catch(() => undefined);
    };

    const socket = getChatSocket();
    const onSocketCall = () => check();
    // The caller hung up: the call is over here too, at once (no waiting for the poll).
    const onSocketEnded = (payload: { callId?: string } | null) => {
      const callId = payload?.callId;
      if (!callId) return;
      handledRef.current.add(callId);
      setIncoming((current) => (current?.id === callId ? null : current));
    };
    socket?.on("call:incoming", onSocketCall);
    socket?.on("call:ended", onSocketEnded);
    check();
    const timer = setInterval(check, 3000);

    return () => {
      active = false;
      socket?.off("call:incoming", onSocketCall);
      socket?.off("call:ended", onSocketEnded);
      clearInterval(timer);
    };
  }, [accessToken]);

  // A call from a notification: show it here (Accept picks up at once).
  useEffect(
    () =>
      onShowIncomingCall((payload) => {
        // A notification for a call already answered or turned down is stale: nothing to show.
        if (handledRef.current.has(payload.callId)) return;
        if (payload.autoAccept) autoAcceptCallIdRef.current = payload.callId;
        // The notification (tapped, or its Accept) brings the call back. Locked phone or app open: the whole screen.
        setHiddenId(null);
        setFullScreenId(callRinger?.isDeviceLocked?.() || AppState.currentState === "active" ? payload.callId : null);
        setIncoming((current) =>
          current?.id === payload.callId
            ? current
            : { id: payload.callId, callerId: payload.callerId, callerName: payload.callerName, mode: payload.mode },
        );
      }),
    [],
  );

  useEffect(() => {
    if (!incomingId || busy) return;
    // Accept chosen on the notification: picked up at once, no ringing.
    if (autoAcceptCallIdRef.current === incomingId) {
      callRinger?.stopRing();
      return;
    }
    // The phone app: the phone's own ringtone and ring volume, vibrate or silent as the phone is set (like WhatsApp).
    if (callRinger) {
      callRinger.startRing();
      return () => callRinger?.stopRing();
    }
    const ring = ringtone.startRinging();
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([400, 200, 400, 200, 400]);
    } else if (Platform.OS !== "web") {
      Vibration.vibrate([0, 400, 200, 400], true);
    }
    return () => {
      ring.stop();
      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(0);
      else if (Platform.OS !== "web") Vibration.cancel();
    };
  }, [incomingId, busy]);

  useEffect(() => {
    setIncomingCallShowing(!!incomingId);
    return () => setIncomingCallShowing(false);
  }, [incomingId]);

  // The screen stays lit while it rings (a locked phone goes dark after about 10 seconds).
  useEffect(() => {
    if (!incomingId || busy) return;
    callRinger?.keepScreenOn?.(true);
    return () => callRinger?.keepScreenOn?.(false);
  }, [incomingId, busy]);

  // A call that opened the app over the lock screen: once it is over, the lock screen is back.
  // Not before there was one: opened by a call, the app starts with none loaded yet, and
  // letting go then would put the lock screen back over the ringing call.
  const hadCallRef = useRef(false);
  useEffect(() => {
    if (incomingId || busy) {
      hadCallRef.current = true;
      return;
    }
    if (!hadCallRef.current) return;
    hadCallRef.current = false;
    callRinger?.releaseLockScreen?.();
  }, [incomingId, busy]);
  useEffect(
    () =>
      onIncomingCallOver(() => {
        if (!hadCallRef.current) callRinger?.releaseLockScreen?.();
      }),
    [],
  );

  useEffect(() => {
    if (!incomingId || busy || autoAcceptCallIdRef.current !== incomingId) return;
    autoAcceptCallIdRef.current = null;
    acceptRef.current();
  }, [incomingId, busy]);

  const floating = !!incoming && !busy && hiddenId !== incoming.id && fullScreenId !== incoming.id;

  // The floating card: Android back puts it away, before anything else gets the back press.
  useEffect(() => {
    if (!floating || !incomingId || Platform.OS === "web") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setHiddenId(incomingId);
      return true;
    });
    return () => sub.remove();
  }, [floating, incomingId]);

  if (!incoming || busy || hiddenId === incoming.id) return null;

  const close = () => {
    setIncoming(null);
    setReplyOpen(false);
  };

  const decline = (reply?: string) => {
    handledRef.current.add(incoming.id);
    void callApi.respond(accessToken, incoming.id, false).catch(() => undefined);
    if (reply) {
      const message: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: "text",
        text: reply,
        createdAt: Date.now(),
        status: "sent",
      };
      void chatApi.sendMessage(accessToken, incoming.callerId, message).catch(() => undefined);
    }
    close();
  };

  const accept = () => {
    handledRef.current.add(incoming.id);
    void callApi.respond(accessToken, incoming.id, true).catch(() => undefined);
    callSession.begin({
      mode: incoming.mode,
      callId: incoming.id,
      isCaller: false,
      match: matchFromSocialUser({
        userId: incoming.callerId,
        username: "",
        name: incoming.callerName || "Someone",
        avatarUrl: null,
        isPrivate: false,
      }),
      isCoupleMode: false,
    });
    close();
  };
  acceptRef.current = accept;

  const callerName = incoming.callerName || "Someone";
  const initial = callerName.charAt(0).toUpperCase();

  if (floating) {
    return (
      <IncomingBanner
        callerName={callerName}
        mode={incoming.mode}
        top={insets.top + 8}
        onAccept={accept}
        onDecline={() => decline()}
      />
    );
  }

  return (
    <Modal
      visible
      transparent={false}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        // Android back: the reply list closes first; then the call screen goes away. The call keeps
        // ringing and stays in its notification, so it is answered from there. It never cuts the call.
        if (replyOpen) setReplyOpen(false);
        else setHiddenId(incoming.id);
      }}
    >
      <LinearGradient
        colors={["#B0245F", "#1E1B4B"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: insets.top + 56,
          paddingBottom: insets.bottom + 48,
          paddingHorizontal: 24,
        }}
      >
        <View accessibilityRole="alert" style={{ alignItems: "center", gap: 14 }}>
          <View
            style={{
              width: 150,
              height: 150,
              borderRadius: 75,
              backgroundColor: "rgba(255,255,255,0.18)",
              borderWidth: 2,
              borderColor: "rgba(255,255,255,0.5)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontFamily: fonts.display, fontSize: 60, color: "#FFFFFF" }}>{initial}</Text>
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 32, color: "#FFFFFF" }}>{callerName}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 16, color: "#FBE3EE" }}>
            Incoming {incoming.mode} call
          </Text>
        </View>

        {replyOpen ? (
          <View style={{ width: "100%", gap: 8 }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF", textAlign: "center", marginBottom: 4 }}>
              Reply with a message
            </Text>
            {REPLIES.map((line) => (
              <Pressable
                key={line}
                accessibilityRole="button"
                accessibilityLabel={`Send reply: ${line}`}
                onPress={() => decline(line)}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 13,
                  borderRadius: 16,
                  backgroundColor: "rgba(255,255,255,0.16)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.3)",
                }}
              >
                <Text style={{ fontFamily: fonts.body, fontSize: 15, color: "#FFFFFF" }}>{line}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={{ width: "100%" }} />
        )}

        <View style={{ width: "100%", flexDirection: "row", justifyContent: "space-around" }}>
          <CallButton
            icon="chatbubble-ellipses"
            label="Reply"
            color="rgba(255,255,255,0.22)"
            onPress={() => setReplyOpen((open) => !open)}
            delay={0}
          />
          <CallButton
            icon="call"
            label="Decline"
            color={DECLINE_RED}
            hangUp
            onPress={() => decline()}
            onSwipeUp={() => decline()}
            delay={220}
          />
          <CallButton
            icon={incoming.mode === "video" ? "videocam" : "call"}
            label="Accept"
            color={ACCEPT_GREEN}
            onPress={accept}
            onSwipeUp={accept}
            delay={440}
          />
        </View>
      </LinearGradient>
    </Modal>
  );
}
