import { Text, View } from "react-native";
import { GlassCard } from "./GlassCard";
import { intentBadges, type IntentBadgeInput } from "../domain/intentBadges";
import { fonts, palette, radius } from "../theme";

/** The intent chips for one profile. Renders nothing when there are none. */
export function IntentBadges({
  input,
  marginTop = 10,
  center = false,
  glass = false,
}: {
  input: IntentBadgeInput;
  marginTop?: number;
  /** Centre the chips, for profiles laid out down the middle. */
  center?: boolean;
  /** Frosted-glass chips, for the "Looking for" glass card. */
  glass?: boolean;
}) {
  const badges = intentBadges(input);
  if (!badges.length) return null;
  return (
    <View
      accessibilityLabel={`What they want: ${badges.map((b) => b.label.replace(/^\S+\s/, "")).join(", ")}`}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: center ? "center" : "flex-start",
        gap: 6,
        marginTop,
      }}
    >
      {badges.map((badge) => (
        <View
          key={badge.key}
          style={{
            borderRadius: radius.pill,
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: glass ? "rgba(255,255,255,0.6)" : palette.paperSand,
            borderWidth: 1,
            borderColor: glass ? "rgba(255,255,255,0.95)" : palette.rule,
          }}
        >
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: palette.ink }}>{badge.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * "Looking for" - the intent chips as their own section, below About, so
 * the top of a profile stays clean: photo, name, city, hobbies.
 * It is a frosted-glass card, unlike About.
 */
export function IntentSection({ input }: { input: IntentBadgeInput }) {
  if (!intentBadges(input).length) return null;
  return (
    <GlassCard title="Looking for" style={{ marginTop: 16 }}>
      <IntentBadges input={input} marginTop={0} glass />
    </GlassCard>
  );
}
