import { useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable, Text, View } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { appUpdateApi, type AppUpdate } from "../../api/appUpdateApi";
import { Modal } from "../../components/BackModal";
import { fonts, palette } from "../../theme";

/** Remembers the version the user chose "Later" for, so an optional update is not asked again. */
const DISMISSED_KEY = "apnajoda.update.dismissed";

/** This installed build's Android version code (from app.json). */
function installedCode(): number {
  const code = (Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode;
  return Number(code) || 0;
}

/**
 * The "update available" popup, like other apps have. Checked each time the app
 * opens or comes back to the front: an optional update can be put off with "Later" (until a newer one comes),
 * a required one cannot.
 */
export function AppUpdatePrompt() {
  const [update, setUpdate] = useState<AppUpdate | null>(null);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let live = true;
    const check = async () => {
      const found = await appUpdateApi.check(installedCode());
      if (!live || !found || found.update === "none") return;
      if (found.update === "optional") {
        const dismissed = await AsyncStorage.getItem(DISMISSED_KEY).catch(() => null);
        if (dismissed === String(found.latest)) return;
      }
      if (live) setUpdate(found);
    };
    void check();
    // Also when the app comes back from the background, so a release reaches people who never close it.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  if (!update) return null;
  const required = update.update === "required";

  const later = async () => {
    setUpdate(null);
    await AsyncStorage.setItem(DISMISSED_KEY, String(update.latest)).catch(() => undefined);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!required) void later(); }}>
      <View style={{ flex: 1, backgroundColor: "rgba(20,12,30,0.6)", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View style={{ width: "100%", maxWidth: 360, borderRadius: 24, backgroundColor: "#FFFFFF", padding: 22, gap: 12 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 22, color: palette.ink }}>
            Update available
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.slate }}>
            {required
              ? "This version of Apnajoda is no longer supported. Please update to continue."
              : "A new version of Apnajoda is out. Update now for the latest features and fixes."}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Update now"
            onPress={() => void Linking.openURL(update.storeUrl)}
            style={{ minHeight: 48, borderRadius: 24, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>Update now</Text>
          </Pressable>
          {!required && (
            <Pressable accessibilityRole="button" accessibilityLabel="Later" onPress={() => void later()} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.slate }}>Later</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
