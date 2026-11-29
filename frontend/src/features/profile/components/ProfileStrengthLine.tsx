import { Pressable, Text, View } from "react-native";

import { fonts, palette } from "../../../theme";

/** Profile strength as one thin line: a label, a percentage and a slim bar. Tap it to finish the profile. */
export function ProfileStrengthLine({ score, onPress }: { score: number; onPress?: () => void }) {
  const done = score >= 100;
  const width = Math.max(0, Math.min(100, score));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? "Profile strength complete" : `Profile strength ${score} percent`}
      disabled={!onPress}
      onPress={onPress}
      style={{ gap: 6 }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: palette.slate }}>Profile strength</Text>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: done ? palette.emerald : palette.crimson }}>
          {done ? "Complete" : `${score}%`}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: palette.rule, overflow: "hidden" }}>
        <View style={{ width: `${width}%`, height: 4, backgroundColor: palette.crimson }} />
      </View>
    </Pressable>
  );
}