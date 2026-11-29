/**
 * The gentle nudges from Time management, shown over whatever screen is open:
 * a reminder when the daily limit is reached, and one when the app is open
 * inside the sleep window. Each shows once a day while the app is open.
 *
 * One sheet serves both, so the screen never has two sheets to swap between.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Sheet } from "../../posts/PostSheets";
import { fonts, palette } from "../../../theme";
import { clockLabel, formatDuration, sleepWindowLabel, timeLabel } from "./usageMath";
import { nudgeDue, type Nudge } from "./nudges";
import { checkUsageNow, loadTimeSettings, startUsageTracking } from "./usageStore";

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
  // `nudge` keeps the last reminder's words; `open` is whether its sheet is up.
  const [nudge, setNudge] = useState<Nudge | null>(null);
  const [open, setOpen] = useState(false);
  // The tracker is started once, so it reads these refs for the latest values.
  const enabledRef = useRef(enabled);
  const shownRef = useRef(new Set<string>());

  // Once the member is signed in (or the screen allows nudges), look at the time at once.
  useEffect(() => {
    enabledRef.current = enabled;
    if (enabled) checkUsageNow();
  }, [enabled]);

  // Each minute, when the app opens, and when it comes back: read the settings
  // fresh, then show whichever reminder is due.
  useEffect(
    () =>
      startUsageTracking((todayMs, now) => {
        void loadTimeSettings().then((settings) => {
          if (!enabledRef.current) return;
          const due = nudgeDue(now, todayMs, settings, shownRef.current);
          if (!due) return;
          shownRef.current.add(due.key);
          setNudge(due);
          setOpen(true);
        });
      }),
    [],
  );

  const close = () => setOpen(false);
  const openSettings = () => {
    setOpen(false);
    onOpenSettings();
  };

  return (
    <Sheet visible={open} title={nudge?.kind === "sleep" ? "Sleep mode" : "Daily limit reached"} onClose={close}>
      {nudge?.kind === "limit" && (
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
          <Body>
            You have been on Apnajoda for {formatDuration(nudge.todayMs)} today. Your limit is {formatDuration(nudge.minutes * 60 * 1000)}.
          </Body>
          <Body>Take a break: step away, stretch, and come back when you are ready.</Body>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            <Button label="Change limit" onPress={openSettings} />
            <Button label="Got it" primary onPress={close} />
          </View>
        </View>
      )}
      {nudge?.kind === "sleep" && (
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
          <Body>
            It is {clockLabel(nudge.now)} now. Sleep mode is on from {sleepWindowLabel(nudge.from, nudge.to)}, so rest and put your phone
            down.
          </Body>
          <Body>Apnajoda will be here at {timeLabel(nudge.to)}.</Body>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            <Button label="Change time" onPress={openSettings} />
            <Button label="Got it" primary onPress={close} />
          </View>
        </View>
      )}
    </Sheet>
  );
}
