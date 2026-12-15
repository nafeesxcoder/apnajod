import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { Modal } from "../../components/BackModal";
import { fonts, palette } from "../../theme";
import { callRinger } from "../../../modules/call-ringer";

/** The day the member was last asked; asked again each day until full-screen calls are allowed. */
const ASKED_KEY = "apnajoda.fullscreen.asked";
const today = () => new Date().toISOString().slice(0, 10);

/**
 * On Android 14 and later a call lights the screen and shows over the lock screen only when
 * full-screen calls are allowed for the app. Asks once a day until they are allowed, and opens
 * the phone's switch for it.
 */
export function FullScreenCallPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "android" || !callRinger) return;
    let live = true;
    void (async () => {
      const asked = await AsyncStorage.getItem(ASKED_KEY).catch(() => null);
      if (!live || asked === today()) return;
      if (!callRinger.canUseFullScreen()) setOpen(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    void AsyncStorage.setItem(ASKED_KEY, today()).catch(() => undefined);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: "rgba(16,8,28,0.6)", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View style={{ width: "100%", maxWidth: 360, borderRadius: 24, backgroundColor: "#FFFFFF", padding: 22, gap: 12 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 22, color: palette.ink }}>
            Calls on your lock screen
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.slate }}>
            So a call lights up your screen and shows even when the phone is locked, like a normal call, allow full-screen calls for Apnajoda.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Allow full-screen calls"
            onPress={() => {
              callRinger?.openFullScreenSettings();
              close();
            }}
            style={{ minHeight: 48, borderRadius: 24, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>Allow</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Later" onPress={close} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.slate }}>Later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
