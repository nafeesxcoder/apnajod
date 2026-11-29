/**
 * Time management, like Instagram's: how long you used Apnajoda on this phone
 * (a daily average and the last seven days), and two settings: a daily limit
 * and sleep mode. The numbers never leave the phone.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";

import { Sheet } from "../../posts/PostSheets";
import { fonts, palette, typeScale } from "../../../theme";
import {
  LIMIT_OPTIONS,
  dailyAverageMs,
  dayKey,
  dayLabel,
  formatDuration,
  lastDays,
  limitLabel,
  type UsageByDay,
} from "./usageMath";
import { defaultTimeSettings, readUsage, saveTimeSettings, loadTimeSettings, onTimeSettingsChange, type TimeSettings } from "./usageStore";

const BAR_MAX = 150;
const MINUTE = 60 * 1000;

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
          <View
            key={day.key}
            accessible
            accessibilityLabel={`${day.label}: ${formatDuration(day.ms)}`}
            style={{ flex: 1, alignItems: "center" }}
          >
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
            <Text
              style={{
                marginTop: 8,
                fontFamily: isToday ? fonts.bodyBold : fonts.body,
                fontSize: 12,
                color: isToday ? palette.ink : palette.slate,
              }}
            >
              {day.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** One choice in a sheet, with a tick on the one picked. */
function Choice({ label, picked, onPress }: { label: string; picked: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, minHeight: 52 }}
    >
      <Text style={{ flex: 1, fontFamily: picked ? fonts.bodySemi : fonts.body, fontSize: 15, color: palette.ink }}>{label}</Text>
      {picked && <Ionicons name="checkmark" size={22} color={palette.crimson} />}
    </Pressable>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <Text style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, fontFamily: fonts.body, fontSize: 13, color: palette.slate, lineHeight: 19 }}>
      {children}
    </Text>
  );
}

export function TimeManagementScreen({ onBack }: { onBack: () => void }) {
  const [usage, setUsage] = useState<UsageByDay>({});
  const [settings, setSettings] = useState<TimeSettings>(defaultTimeSettings);
  const [now, setNow] = useState(() => new Date());
  const [sheet, setSheet] = useState<null | "limit" | "sleep" | "about">(null);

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

        <Text
          style={{
            paddingHorizontal: 16,
            paddingTop: 18,
            paddingBottom: 6,
            fontFamily: fonts.bodySemi,
            fontSize: typeScale.label,
            color: palette.slate,
          }}
        >
          Manage your time
        </Text>
        <SettingRow icon="hourglass-outline" label="Daily limit" value={limitLabel(settings.limitMinutes)} onPress={() => setSheet("limit")} />
        <SettingRow icon="moon-outline" label="Sleep mode" value={settings.sleepMode ? "On" : "Off"} onPress={() => setSheet("sleep")} />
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

      <Sheet visible={sheet === "sleep"} title="Sleep mode" onClose={() => setSheet(null)}>
        <View style={{ paddingVertical: 6 }}>
          <Choice
            label="Off"
            picked={!settings.sleepMode}
            onPress={() => {
              change({ ...settings, sleepMode: false });
              setSheet(null);
            }}
          />
          <Choice
            label="On, 10 PM to 7 AM"
            picked={settings.sleepMode}
            onPress={() => {
              change({ ...settings, sleepMode: true });
              setSheet(null);
            }}
          />
          <Note>When you open Apnajoda between 10 PM and 7 AM, it gently reminds you to rest.</Note>
        </View>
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
