import { Pressable, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";

import { fonts, palette } from "../../../theme";

/**
 * Profile strength as a slim frosted-glass strip, one row: the label, a thin
 * glowing bar and the number in a small glass chip. Tap it to finish the
 * profile. At 100% it shows Complete.
 */
export function ProfileStrengthLine({ score, onPress }: { score: number; onPress?: () => void }) {
  const done = score >= 100;
  const width = Math.max(0, Math.min(100, score));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? "Profile strength complete" : `Profile strength ${score} percent`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        borderRadius: 14,
        overflow: "hidden",
        shadowColor: palette.navy,
        shadowOpacity: 0.1,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
      }}
    >
      <BlurView intensity={55} tint="light" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.88)", "rgba(255,255,255,0.55)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      />

      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 10 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: palette.ink }}>Profile strength</Text>
        <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: "rgba(176,36,95,0.14)", overflow: "hidden" }}>
          <LinearGradient
            colors={[palette.crimsonSoft, palette.crimson]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ width: `${width}%`, height: 5, borderRadius: 3 }}
          />
        </View>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: done ? "rgba(31,122,90,0.14)" : "rgba(176,36,95,0.12)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.9)",
          }}
        >
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 11, color: done ? palette.emerald : palette.crimson }}>
            {done ? "Complete" : `${score}%`}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}