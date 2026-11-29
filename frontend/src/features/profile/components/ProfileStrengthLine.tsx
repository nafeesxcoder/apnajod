import { Pressable, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import { fonts, palette } from "../../../theme";

/**
 * Profile strength as a slim frosted-glass strip: a real blur, a soft sheen
 * across the top, a glowing gradient bar, and a glass chip with the number.
 * Tap it to finish the profile. At 100% it shows Complete.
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
        borderRadius: 18,
        overflow: "hidden",
        shadowColor: palette.navy,
        shadowOpacity: 0.12,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 4,
      }}
    >
      <BlurView intensity={55} tint="light" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.88)", "rgba(255,255,255,0.5)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.9)", "rgba(255,255,255,0)"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: "absolute", top: 0, right: 0, left: 0, height: "55%" }}
      />

      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name={done ? "sparkles" : "sparkles-outline"} size={14} color={done ? palette.emerald : palette.crimson} />
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: palette.ink }}>Profile strength</Text>
          </View>
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 3,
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

        <View style={{ height: 6, borderRadius: 3, backgroundColor: "rgba(176,36,95,0.14)", overflow: "hidden" }}>
          <LinearGradient
            colors={[palette.crimsonSoft, palette.crimson]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ width: `${width}%`, height: 6, borderRadius: 3, shadowColor: palette.crimson, shadowOpacity: 0.5, shadowRadius: 6 }}
          />
        </View>
      </View>
    </Pressable>
  );
}