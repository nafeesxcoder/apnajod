/**
 * Time management, like Instagram's: how long you used Apnajoda on this phone
 * (a daily average and the last seven days), and two settings: a daily limit
 * and sleep mode, with a start and an end you pick yourself. The numbers
 * never leave the phone.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";

import { Sheet } from "../../posts/PostSheets";
import { fonts, palette, typeScale } from "../../../theme";
import {
  LIMIT_OPTIONS,
  SLEEP_TIME_OPTIONS,
  dailyAverageMs,
  dayKey,
  dayLabel,
  defaultTimeSettings,
  formatDuration,
  lastDays,
  limitLabel,
  sleepWindowLabel,
  timeLabel,
  type TimeSettings,
  type UsageByDay,
} from "./usageMath";
import { loadTimeSettings, onTimeSettingsChange, readUsage, saveTimeSettings } from "./usageStore";

const BAR_MAX = 150;
const MINUTE = 60 * 1000;
const TIME_ROW = 48;

function SettingRow({ icon, label, value, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 15 }}
    >
      <Ionicons name={icon} size={22} color={palette.ink} />
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: typeScale.body, color: palette.ink }}>{label}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body, color: palette.slate }}>{value}</Text>
      <Ionicons name="chevron-forward" size={18} color={palette.slate} />
    </Pressable>
  );
}

/** The seven bars: one per day, the tallest is the busiest day of the week. */
function UsageChart({ usage, now }: { usage: UsageByDay; now: Date }) {
  const days = lastDays(now).map((day) => ({ key: dayKey(day), label: dayLabel(day, now), ms: usage[dayKey(day)] ?? 0 }));
  const top = Math.max(MINUTE, ...days.map((day) => day.ms));
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12 }}>
      {days.map((day) => {
        const isToday = day.label === "Today";
        return (
          <View key={day.key} accessible accessibilityLabel={`${day.label}: ${formatDuration(day.ms)}`} style={{ flex: 1, alignItems: "center" }}>
            <View style={{ height: BAR_MAX, justifyContent: "flex-end", alignItems: "center" }}>
              <View
                style={{
                  width: 26,
                  height: Math.max(day.ms > 0 ? 6 : 2, (day.ms / top) * BAR_MAX),
                  borderRadius: 8,
                  backgroundColor: day.ms > 0 ? palette.crimson : palette.rule,
                }}
              />
            </View>
            <Text style={{ marginTop: 8, fontFamily: isToday ? fonts.bodyBold : fonts.body, fontSize: 12, color: isToday ? palette.ink : palette.slate }}>
              {day.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** One choice in a sheet, with a tick on the one picked. */
function Choice({ label, picked, disabled, onPress }: { label: string; picked: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: picked, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, minHeight: TIME_ROW, opacity: disabled ? 0.4 : 1 }}
    >
      <Text style={{ flex: 1, fontFamily: picked ? fonts.bodySemi : fonts.body, fontSize: 15, color: palette.ink }}>{label}</Text>
      {picked && <Ionicons name="checkmark" size={22} color={palette.crimson} />}
    </Pressable>
  );
}

/** "Starts  10 PM >" inside the sleep sheet: tap it to pick the time. */
function TimeRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, minHeight: 56 }}
    >
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: palette.ink }}>{label}</Text>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink }}>{value}</Text>
      <Ionicons name="chevron-forward" size={18} color={palette.slate} style={{ marginLeft: 6 }} />
    </Pressable>
  );
}

/**
 * Every half hour of the day, to pick a start or an end. The time you already
 * have is ticked and scrolled into view; the other end's time is greyed out,
 * since the window cannot start and end at the same time.
 */
function TimeList({
  title,
  picked,
  avoid,
  onBack,
  onPick,
}: {
  title: string;
  picked: number;
  avoid: number;
  onBack: () => void;
  onPick: (minute: number) => void;
}) {
  const scroller = useRef<ScrollView>(null);
  const index = Math.max(0, SLEEP_TIME_OPTIONS.indexOf(picked));
  useEffect(() => {
    scroller.current?.scrollTo({ y: Math.max(0, index * TIME_ROW - TIME_ROW * 2), animated: false });
  }, [index]);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to sleep mode" onPress={onBack} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 20, minHeight: 44 }}>
        <Ionicons name="chevron-back" size={18} color={palette.crimson} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: palette.crimson }}>Sleep mode</Text>
      </Pressable>
      <Text style={{ paddingHorizontal: 20, paddingBottom: 6, fontFamily: fonts.bodySemi, fontSize: typeScale.label, color: palette.slate }}>{title}</Text>
      <ScrollView ref={scroller} style={{ height: 380 }} showsVerticalScrollIndicator>
        {SLEEP_TIME_OPTIONS.map((minute) => (
          <Choice key={minute} label={timeLabel(minute)} picked={minute === picked} disabled={minute === avoid} onPress={() => onPick(minute)} />
        ))}
      </ScrollView>
    </View>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <Text style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, fontFamily: fonts.body, fontSize: 13, color: palette.slate, lineHeight: 19 }}>{children}</Text>;
}

export function TimeManagementScreen({ onBack }: { onBack: () => void }) {
  const [usage, setUsage] = useState<UsageByDay>({});
  const [settings, setSettings] = useState<TimeSettings>(defaultTimeSettings);
  const [now, setNow] = useState(() => new Date());
  const [sheet, setSheet] = useState<null | "limit" | "sleep" | "about">(null);
  // Inside the sleep sheet: the main choices, or the list for the start or the end.
  const [sleepStep, setSleepStep] = useState<"main" | "from" | "to">("main");

  // The chart follows the time as it goes; the app saves it about once a minute.
  useEffect(() => {
    let live = true;
    const refresh = () => {
      setNow(new Date());
      void readUsage().then((next) => live && setUsage(next));
    };
    refresh();
    const timer = setInterval(refresh, 30 * 1000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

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

  const change = (next: TimeSettings) => {
    setSettings(next);
    void saveTimeSettings(next);
  };

  const closeSleep = () => {
    setSheet(null);
    setSleepStep("main");
  };

  const average = dailyAverageMs(usage, now);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.paperBase }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={palette.ink} />
        </Pressable>
        <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: typeScale.title, color: palette.ink }}>Time management</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="About time management" onPress={() => setSheet("about")} hitSlop={10}>
          <Ionicons name="information-circle-outline" size={24} color={palette.ink} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 60 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 36, color: palette.ink }}>{formatDuration(average)}</Text>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 16, color: palette.ink, marginTop: 2 }}>Daily average</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, marginTop: 6, lineHeight: 19 }}>
            Average time that you spent per day using Apnajoda on this phone in the last week.
          </Text>
        </View>

        <View style={{ marginTop: 22 }}>
          <UsageChart usage={usage} now={now} />
        </View>

        <View style={{ height: 8, backgroundColor: palette.ruleSoft, marginTop: 22 }} />

        <Text style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, fontFamily: fonts.bodySemi, fontSize: typeScale.label, color: palette.slate }}>
          Manage your time
        </Text>
        <SettingRow icon="hourglass-outline" label="Daily limit" value={limitLabel(settings.limitMinutes)} onPress={() => setSheet("limit")} />
        <SettingRow
          icon="moon-outline"
          label="Sleep mode"
          value={settings.sleepMode ? sleepWindowLabel(settings.sleepFrom, settings.sleepTo) : "Off"}
          onPress={() => {
            setSleepStep("main");
            setSheet("sleep");
          }}
        />
      </ScrollView>

      <Sheet visible={sheet === "limit"} title="Daily limit" onClose={() => setSheet(null)}>
        <View style={{ paddingVertical: 6 }}>
          <Choice
            label="Off"
            picked={!settings.limitMinutes}
            onPress={() => {
              change({ ...settings, limitMinutes: null });
              setSheet(null);
            }}
          />
          {LIMIT_OPTIONS.map((minutes) => (
            <Choice
              key={minutes}
              label={formatDuration(minutes * MINUTE)}
              picked={settings.limitMinutes === minutes}
              onPress={() => {
                change({ ...settings, limitMinutes: minutes });
                setSheet(null);
              }}
            />
          ))}
          <Note>When you reach your limit for the day, Apnajoda shows a reminder to take a break. You can still keep using it.</Note>
        </View>
      </Sheet>

      <Sheet
        visible={sheet === "sleep"}
        title={sleepStep === "main" ? "Sleep mode" : sleepStep === "from" ? "Sleep starts" : "Sleep ends"}
        tall={sleepStep !== "main"}
        onClose={closeSleep}
      >
        {sleepStep === "main" ? (
          <View style={{ paddingVertical: 6 }}>
            <Choice label="Off" picked={!settings.sleepMode} onPress={() => change({ ...settings, sleepMode: false })} />
            <Choice label="On" picked={settings.sleepMode} onPress={() => change({ ...settings, sleepMode: true })} />
            <View style={{ height: 1, backgroundColor: palette.ruleSoft, marginVertical: 6, marginHorizontal: 20 }} />
            <TimeRow label="Starts" value={timeLabel(settings.sleepFrom)} onPress={() => setSleepStep("from")} />
            <TimeRow label="Ends" value={timeLabel(settings.sleepTo)} onPress={() => setSleepStep("to")} />
            <Note>
              {settings.sleepMode
                ? `Sleep mode is on from ${sleepWindowLabel(settings.sleepFrom, settings.sleepTo)}. If you open Apnajoda in these hours, it reminds you to rest.`
                : `Turn Sleep mode on to get a reminder to rest when you open Apnajoda from ${sleepWindowLabel(settings.sleepFrom, settings.sleepTo)}.`}
            </Note>
          </View>
        ) : sleepStep === "from" ? (
          <TimeList
            title="Choose when sleep starts"
            picked={settings.sleepFrom}
            avoid={settings.sleepTo}
            onBack={() => setSleepStep("main")}
            onPick={(minute) => {
              change({ ...settings, sleepFrom: minute });
              setSleepStep("main");
            }}
          />
        ) : (
          <TimeList
            title="Choose when sleep ends"
            picked={settings.sleepTo}
            avoid={settings.sleepFrom}
            onBack={() => setSleepStep("main")}
            onPick={(minute) => {
              change({ ...settings, sleepTo: minute });
              setSleepStep("main");
            }}
          />
        )}
      </Sheet>

      <Sheet visible={sheet === "about"} title="Time management" onClose={() => setSheet(null)}>
        <Note>
          Apnajoda counts the time it is open on this phone, one total for each day. These numbers stay on this phone only. Nobody else
          sees them.
        </Note>
      </Sheet>
    </SafeAreaView>
  );
}
