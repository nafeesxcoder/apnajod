/**
 * The gentle nudges from Time management: a reminder once a day when the
 * daily limit is reached, and one when the app opens during sleep hours.
 * Each shows at most once a day while the app is open.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Sheet } from "../../posts/PostSheets";
import { fonts, palette } from "../../../theme";
import { dayKey, formatDuration, isSleepTime, limitReached } from "./usageMath";
import { defaultTimeSettings, loadTimeSettings, onTimeSettingsChange, startUsageTracking, type TimeSettings } from "./usageStore";

type Nudge = { kind: "limit"; minutes: number; todayMs: number } | { kind: "sleep" };

function Button({ label, primary, onPress }: { label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        minHeight: 46,
        borderRadius: 999,
        backgroundColor: primary ? palette.navy : palette.paperSand,
      }}
    >
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: primary ? "#FFFFFF" : palette.ink }}>{label}</Text>
    </Pressable>
  );
}

function Body({ children }: { children: ReactNode }) {
  return <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.ink }}>{children}</Text>;
}

export function TimeNudgeHost({ enabled, onOpenSettings }: { enabled: boolean; onOpenSettings: () => void }) {
  const [settings, setSettings] = useState<TimeSettings>(defaultTimeSettings);
  const [nudge, setNudge] = useState<Nudge | null>(null);
  // The tracker's callback is set up once, so it reads the latest values here.
  const settingsRef = useRef(settings);
  const enabledRef = useRef(enabled);
  const shownRef = useRef(new Set<string>());

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    let live = true;
    const refresh = () => void loadTimeSettings().then((next) => live && setSettings(next));
    refresh();
    const off = onTimeSettingsChange(refresh);
    return () => {
      live = false;
      off();
    };
  }, []);

  useEffect(
    () =>
      startUsageTracking((todayMs, now) => {
        if (!enabledRef.current) return;
        const { limitMinutes, sleepMode } = settingsRef.current;
        const day = dayKey(now);
        if (limitMinutes && limitReached(todayMs, limitMinutes) && !shownRef.current.has(`limit-${day}`)) {
          shownRef.current.add(`limit-${day}`);
          setNudge({ kind: "limit", minutes: limitMinutes, todayMs });
          return;
        }
        if (sleepMode && isSleepTime(now) && !shownRef.current.has(`sleep-${day}`)) {
          shownRef.current.add(`sleep-${day}`);
          setNudge({ kind: "sleep" });
        }
      }),
    [],
  );

  const close = () => setNudge(null);
  const limit = nudge?.kind === "limit" ? nudge : null;

  return (
    <>
      <Sheet visible={!!limit} title="Daily limit reached" onClose={close}>
        {limit && (
          <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
            <Body>
              You have been on Apnajoda for {formatDuration(limit.todayMs)} today. Your limit is {formatDuration(limit.minutes * 60 * 1000)}.
            </Body>
            <Body>Take a break: step away, stretch, and come back when you are ready.</Body>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
              <Button label="Change limit" onPress={() => { close(); onOpenSettings(); }} />
              <Button label="Got it" primary onPress={close} />
            </View>
          </View>
        )}
      </Sheet>

      <Sheet visible={nudge?.kind === "sleep"} title="Time to rest" onClose={close}>
        {nudge?.kind === "sleep" && (
          <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
            <Body>It is late. Sleep mode is on, so put your phone down and rest. Apnajoda will be here in the morning.</Body>
            <Button label="Got it" primary onPress={close} />
          </View>
        )}
      </Sheet>
    </>
  );
}
