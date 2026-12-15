import { useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Image, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { appUpdateApi, type AppUpdate, type UpdateNote } from "../../api/appUpdateApi";
import { Modal } from "../../components/BackModal";
import { fonts, palette } from "../../theme";

type PlayUpdates = typeof import("expo-in-app-updates");

/**
 * Google Play's in-app updates: asks Play itself whether a newer version is out,
 * and shows Play's own update screen inside the app. Null where the native part is
 * missing (a build from before it, or the web), so the app falls back to the server.
 */
function playUpdates(): PlayUpdates | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-in-app-updates") as PlayUpdates;
  } catch {
    return null;
  }
}

/** An update found, and whether Play can show its own update screen for it. */
type FoundUpdate = AppUpdate & { play: boolean; immediate: boolean };

/** Remembers the version the user chose "Later" for, so an optional update is not asked again. */
const DISMISSED_KEY = "apnajoda.update.dismissed";

const STORE_URL = "https://play.google.com/store/apps/details?id=com.apnajoda.app";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const APP_ICON = require("../../../assets/apnajoda-mark.png");

/** What's new, when the server sends no list of its own. */
const DEFAULT_NOTES: UpdateNote[] = [
  {
    icon: "call",
    title: "Calls ring like a real call",
    text: "Your phone's own ringtone, even when the app is closed.",
  },
  {
    icon: "eye",
    title: "See who viewed your story",
    text: "Viewer faces on your story and a new activity list.",
  },
  {
    icon: "planet",
    title: "Kundli right in chat",
    text: "Check Gun Milan with your match without leaving the chat.",
  },
  {
    icon: "sparkles",
    title: "Smoother and faster",
    text: "Lots of fixes so everything feels quicker.",
  },
];

/** Each line of "What's new" gets its own colour. */
const NOTE_COLORS = ["#E0457B", "#7C3AED", "#F59E0B", "#10B981", "#3B82F6", "#EC4899"];

/** This installed build's Android version code (from app.json). */
function installedCode(): number {
  const code = (Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode;
  return Number(code) || 0;
}

/**
 * Play first (it knows every release the moment it is live, with nothing to bump),
 * then the server, which also says when an old version must update and what is new.
 */
async function findUpdate(): Promise<FoundUpdate | null> {
  const server = await appUpdateApi.check(installedCode());
  const play = playUpdates();
  const info = play ? await play.checkForUpdate().catch(() => null) : null;
  if (info?.updateAvailable) {
    return {
      update: server?.update === "required" ? "required" : "optional",
      latest: Number(info.storeVersion) || server?.latest || 0,
      storeUrl: server?.storeUrl ?? STORE_URL,
      notes: server?.notes ?? [],
      play: true,
      immediate: !!info.immediateAllowed,
    };
  }
  return server ? { ...server, play: false, immediate: false } : null;
}

/** Play's own update screen inside the app when it can, else the Play Store page. */
async function startUpdate(update: FoundUpdate) {
  const play = update.play ? playUpdates() : null;
  if (play) {
    const started = await play.startUpdate(update.immediate).catch(() => false);
    if (started) return;
  }
  await Linking.openURL(update.storeUrl).catch(() => undefined);
}

/** A known Ionicons name, else a sparkle (the server may name one this build lacks). */
function iconFor(name: string): keyof typeof Ionicons.glyphMap {
  return name in Ionicons.glyphMap ? (name as keyof typeof Ionicons.glyphMap) : "sparkles";
}

/**
 * The "update available" popup: a bright card that says what is new, so people
 * want the update. Checked each time the app opens or comes back to the front: an
 * optional update can be put off with "Later" (until a newer one comes), a required
 * one cannot.
 */
export function AppUpdatePrompt() {
  const [update, setUpdate] = useState<FoundUpdate | null>(null);
  const enter = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const { height: screenHeight } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let live = true;
    const check = async () => {
      const found = await findUpdate();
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

  const shown = !!update;
  useEffect(() => {
    if (!shown) return;
    enter.setValue(0);
    Animated.spring(enter, {
      toValue: 1,
      friction: 7,
      tension: 60,
      useNativeDriver: true,
    }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shown, enter, float]);

  if (!update) return null;
  const required = update.update === "required";
  const notes = update.notes?.length ? update.notes : DEFAULT_NOTES;

  const later = async () => {
    setUpdate(null);
    await AsyncStorage.setItem(DISMISSED_KEY, String(update.latest)).catch(() => undefined);
  };

  const cardMotion = {
    opacity: enter,
    transform: [
      {
        scale: enter.interpolate({
          inputRange: [0, 1],
          outputRange: [0.86, 1],
        }),
      },
    ],
  };
  const rocketMotion = {
    transform: [
      {
        translateY: float.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -7],
        }),
      },
    ],
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!required) void later();
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(16,8,28,0.72)",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <Animated.View
          style={[
            {
              width: "100%",
              maxWidth: 380,
              // However many new features there are, the card fits the screen: the top scrolls, the button stays.
              maxHeight: screenHeight * 0.88,
              borderRadius: 30,
              backgroundColor: "#FFFFFF",
              overflow: "hidden",
              shadowColor: "#B0245F",
              shadowOpacity: 0.35,
              shadowRadius: 30,
              shadowOffset: { width: 0, height: 12 },
              elevation: 18,
            },
            cardMotion,
          ]}
        >
          <ScrollView style={{ flexShrink: 1 }} bounces={false} showsVerticalScrollIndicator={notes.length > 4}>
            {/* Header: the brand gradient, the app's own icon floating, and a little sparkle. */}
            <View
              style={{
                paddingTop: 40,
                paddingBottom: 26,
                paddingHorizontal: 22,
                alignItems: "center",
                overflow: "hidden",
              }}
            >
              <LinearGradient
                colors={["#E0457B", "#B0245F", "#5B21B6"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  width: 180,
                  height: 180,
                  borderRadius: 90,
                  top: -70,
                  right: -50,
                  backgroundColor: "rgba(255,255,255,0.10)",
                }}
              />
              <View
                style={{
                  position: "absolute",
                  width: 120,
                  height: 120,
                  borderRadius: 60,
                  bottom: -60,
                  left: -30,
                  backgroundColor: "rgba(255,255,255,0.08)",
                }}
              />
              <Ionicons name="sparkles" size={18} color="#FFE29A" style={{ position: "absolute", top: 26, left: 40 }} />
              <Ionicons
                name="star"
                size={11}
                color="#FFFFFF"
                style={{
                  position: "absolute",
                  top: 62,
                  right: 56,
                  opacity: 0.8,
                }}
              />
              <Ionicons
                name="sparkles"
                size={13}
                color="#FFFFFF"
                style={{
                  position: "absolute",
                  bottom: 64,
                  right: 34,
                  opacity: 0.7,
                }}
              />

              {/* The app itself, like Play shows it: its icon with a download badge. */}
              <Animated.View style={[{ alignItems: "center", justifyContent: "center" }, rocketMotion]}>
                <View
                  style={{
                    position: "absolute",
                    width: 132,
                    height: 132,
                    borderRadius: 66,
                    backgroundColor: "rgba(255,255,255,0.12)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.25)",
                  }}
                />
                <View
                  style={{
                    width: 100,
                    height: 100,
                    borderRadius: 50,
                    backgroundColor: "#FFFFFF",
                    alignItems: "center",
                    justifyContent: "center",
                    shadowColor: "#2A0A3D",
                    shadowOpacity: 0.35,
                    shadowRadius: 14,
                    shadowOffset: { width: 0, height: 8 },
                    elevation: 12,
                  }}
                >
                  <Image source={APP_ICON} style={{ width: 80, height: 80 }} resizeMode="contain" accessibilityLabel="Apnajoda" />
                </View>
                <View
                  style={{
                    position: "absolute",
                    right: -4,
                    bottom: -4,
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: required ? "#F59E0B" : "#16A34A",
                    borderWidth: 3,
                    borderColor: "#FFFFFF",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name={required ? "alert" : "arrow-down"} size={19} color="#FFFFFF" />
                </View>
              </Animated.View>
              <Text
                accessibilityRole="header"
                style={{
                  fontFamily: fonts.display,
                  fontSize: 26,
                  color: "#FFFFFF",
                  marginTop: 22,
                  textAlign: "center",
                }}
              >
                {required ? "Update required" : "Update Apnajoda"}
              </Text>
              <View
                style={{
                  marginTop: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.2)",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Ionicons name={required ? "shield-checkmark" : "checkmark-circle"} size={14} color="#BBF7D0" />
                <Text
                  style={{
                    fontFamily: fonts.bodySemi,
                    fontSize: 12.5,
                    color: "#FFFFFF",
                  }}
                >
                  {required ? "This version is no longer supported" : "New version ready to install"}
                </Text>
              </View>
            </View>

            {/* What's new. */}
            <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
              <Text
                style={{
                  fontFamily: fonts.bodyBold,
                  fontSize: 12,
                  letterSpacing: 1.4,
                  color: palette.crimson,
                  marginBottom: 10,
                }}
              >
                WHAT'S NEW
                {notes.length > 1 ? ` · ${notes.length} NEW FEATURES` : ""}
              </Text>
              <View style={{ gap: 12 }}>
                {notes.map((note, index) => {
                  const color = NOTE_COLORS[index % NOTE_COLORS.length] ?? "#E0457B";
                  return (
                    <View
                      key={`${note.title}-${index}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 14,
                          backgroundColor: `${color}1F`,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Ionicons name={iconFor(note.icon)} size={21} color={color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontFamily: fonts.bodyBold,
                            fontSize: 15,
                            color: palette.ink,
                          }}
                        >
                          {note.title}
                        </Text>
                        {note.text ? (
                          <Text
                            style={{
                              fontFamily: fonts.body,
                              fontSize: 13,
                              lineHeight: 18,
                              color: palette.slate,
                            }}
                          >
                            {note.text}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {/* Update: always in view, under the list. */}
          <View
            style={{
              padding: 20,
              paddingTop: 14,
              gap: 4,
              borderTopWidth: notes.length > 4 ? 1 : 0,
              borderTopColor: "#F1E4EC",
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Update Apnajoda"
              onPress={() => void startUpdate(update)}
              style={{ borderRadius: 28, overflow: "hidden" }}
            >
              <LinearGradient
                colors={["#E0457B", "#B0245F"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                }}
              />
              <View
                style={{
                  minHeight: 54,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Ionicons name="arrow-down-circle" size={22} color="#FFFFFF" />
                <Text
                  style={{
                    fontFamily: fonts.bodyBold,
                    fontSize: 16.5,
                    color: "#FFFFFF",
                  }}
                >
                  Update Apnajoda
                </Text>
              </View>
            </Pressable>
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 12,
                color: palette.slate,
                textAlign: "center",
                marginTop: 6,
              }}
            >
              Free · takes less than a minute
            </Text>
            {!required && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Later"
                onPress={() => void later()}
                style={{
                  minHeight: 40,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.bodySemi,
                    fontSize: 14,
                    color: palette.slate,
                  }}
                >
                  Maybe later
                </Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
