import type { ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";

import { fonts, palette } from "../theme";

const RADIUS = 24;

/**
 * A frosted-glass card, like the profile strength strip but taller. Two soft
 * glows (crimson and navy) sit behind a blurred pane, so the blur turns them
 * into a frosted sheen; a light rim with a crimson tint catches the edge.
 * Used for "Looking for" and the Boosted members card, so they read as glass
 * over the cream page.
 */
export function GlassCard({
  title,
  right,
  flush = false,
  children,
  style,
}: {
  title: string;
  /** Something small on the title's right, such as a live count. */
  right?: ReactNode;
  /** Edge to edge: square corners, so the card runs from one side of the screen to the other. */
  flush?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const outerRadius = flush ? 0 : RADIUS + 1;
  const innerRadius = flush ? 0 : RADIUS;
  return (
    <View
      style={[
        {
          borderRadius: outerRadius,
          shadowColor: palette.crimson,
          shadowOpacity: 0.14,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 4,
        },
        style,
      ]}
    >
      {/* The rim: a light edge that turns crimson at the middle, like light on glass. */}
      <LinearGradient
        colors={["rgba(255,255,255,0.95)", "rgba(176,36,95,0.28)", "rgba(255,255,255,0.7)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: outerRadius, padding: flush ? 0 : 1 }}
      >
        <View style={{ borderRadius: innerRadius, overflow: "hidden", backgroundColor: palette.paperBase }}>
          <View
            pointerEvents="none"
            style={{ position: "absolute", width: 210, height: 210, borderRadius: 105, top: -90, left: -60, backgroundColor: "rgba(176,36,95,0.5)" }}
          />
          <View
            pointerEvents="none"
            style={{ position: "absolute", width: 170, height: 170, borderRadius: 85, bottom: -70, right: -30, backgroundColor: "rgba(60,70,180,0.4)" }}
          />
          <View
            pointerEvents="none"
            style={{ position: "absolute", width: 120, height: 120, borderRadius: 60, top: 40, right: -40, backgroundColor: "rgba(236,120,160,0.45)" }}
          />
          <BlurView intensity={60} tint="light" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0.22)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          />
          {/* The glass edge catching the light along the top. */}
          <View
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, backgroundColor: "rgba(255,255,255,0.95)" }}
          />
          <View style={{ padding: 18, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, color: palette.ink }}>
                {title}
              </Text>
              {right}
            </View>
            {children}
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}
