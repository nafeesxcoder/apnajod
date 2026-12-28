import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { Modal } from "../../components/BackModal";
import { fonts, palette } from "../../theme";
import { callSession } from "../chat/callSession";
import { isIncomingCallShowing } from "../chat/incomingCallBus";
import { callRinger } from "../../../modules/call-ringer";

/** Set the first time the member is asked: nobody is asked twice. */
const ASKED_KEY = "apnajoda.callswitches.asked";
/** Phones that stop closed apps, but do not say whether Autostart is on. */
const UNREADABLE_AUTOSTART = ["oppo", "realme", "oneplus", "vivo", "huawei", "honor"];

const ASK_AFTER_MS = 6000;

/** The phone is locked (only a call shows the app then), or a call is ringing or on. */
const callIsOn = () => callRinger?.isDeviceLocked?.() === true || isIncomingCallShowing() || callSession.get().mode !== null;

type Missing = "fullScreen" | "lockScreen" | "autostart";

const ASK: Record<Missing, { title: string; text: string; button: string; open: () => void }> = {
  fullScreen: {
    title: "Calls on your lock screen",
    text: "So a call lights up your screen and shows even when the phone is locked, like a normal call, allow full-screen calls for Apnajoda.",
    button: "Allow",
    open: () => void callRinger?.openFullScreenSettings(),
  },
  lockScreen: {
    title: "Calls on your lock screen",
    text: "Your phone hides calls while it is locked. Tap Open settings and turn on “Show on Lock screen” for Apnajoda.",
    button: "Open settings",
    open: () => void callRinger?.openLockScreenSettings?.(),
  },
  autostart: {
    title: "Calls when the app is closed",
    text: "Your phone may stop calls from ringing when Apnajoda is closed. Tap Open settings and turn on Autostart (also called Auto launch) for Apnajoda. If you do not see it, look under Battery.",
    button: "Open settings",
    open: () => void callRinger?.openAutostartSettings(),
  },
};

/** The switches a call on a locked phone needs that are off (or cannot be read), in the order to ask. */
function missingSwitches(): Missing[] {
  if (!callRinger) return [];
  const missing: Missing[] = [];
  if (!callRinger.canUseFullScreen()) missing.push("fullScreen");
  if (callRinger.canShowOnLockScreen?.() === false) missing.push("lockScreen");
  if (callRinger.canAutostart?.() === false || UNREADABLE_AUTOSTART.includes(callRinger.manufacturer())) missing.push("autostart");
  return missing;
}

/**
 * A call lights the screen and shows over the lock screen only when the phone allows it:
 * full-screen calls (Android 14 and later), and the phone maker's own "Show on Lock screen"
 * (Xiaomi, Vivo) and Autostart switches. Asks for what is off one after another, and only
 * once ever: "Not now" is a final answer. Nothing is shown when all are on.
 */
export function FullScreenCallPrompt() {
  const [missing, setMissing] = useState<Missing | null>(null);
  const shownRef = useRef(new Set<Missing>());
  const open = missing !== null;

  useEffect(() => {
    if (Platform.OS !== "android" || !callRinger) return;
    let live = true;
    let done = false;
    const tryToAsk = async () => {
      if (done || !callRinger) return;
      const asked = await AsyncStorage.getItem(ASKED_KEY).catch(() => "1");
      const first = missingSwitches()[0];
      if (asked || !first) {
        done = true;
        return;
      }
      // Never over a call: one opens the app on a locked phone, or is ringing or on now. Asked the next time the app comes up.
      if (!live || done || callIsOn()) return;
      done = true;
      shownRef.current.add(first);
      setMissing(first);
      void AsyncStorage.setItem(ASKED_KEY, "1").catch(() => undefined);
    };
    // A moment after opening, so a call that opened the app is known by then.
    const soon = () => setTimeout(() => void tryToAsk(), ASK_AFTER_MS);
    let timer = soon();
    const sub = AppState.addEventListener("change", (state) => {
      clearTimeout(timer);
      if (state === "active") timer = soon();
    });
    return () => {
      live = false;
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  // Back from the phone's settings: on to the next switch not asked for yet, or done.
  useEffect(() => {
    if (!open) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const next = missingSwitches().find((one) => !shownRef.current.has(one)) ?? null;
      if (next) shownRef.current.add(next);
      setMissing(next);
    });
    return () => sub.remove();
  }, [open]);

  if (!missing) return null;

  const ask = ASK[missing];
  const close = () => setMissing(null);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: "rgba(16,8,28,0.6)", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View style={{ width: "100%", maxWidth: 360, borderRadius: 24, backgroundColor: "#FFFFFF", padding: 22, gap: 12 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 22, color: palette.ink }}>
            {ask.title}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.slate }}>
            {ask.text}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ask.button}
            onPress={ask.open}
            style={{ minHeight: 48, borderRadius: 24, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>{ask.button}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Not now" onPress={close} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.slate }}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
