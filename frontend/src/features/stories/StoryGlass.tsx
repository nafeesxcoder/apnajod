import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";

const FILL = { position: "absolute" as const, top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Frosted glass for the story screen, the same family as the Looking-for card
 * but tuned for dark photos: a blurred pane, a bright rim that turns crimson in
 * the middle, and a light sheen across the top. `glow` lights it up, such as a
 * liked heart. `fill` makes it take the size of its parent (for fixed sizes).
 */
export function GlassSurface({
  radius,
  glow,
  fill = false,
  style,
  children,
}: {
  radius: number;
  glow?: string;
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        {
          borderRadius: radius + 1,
          shadowColor: glow ?? "#000",
          shadowOpacity: glow ? 0.6 : 0.3,
          shadowRadius: glow ? 14 : 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 4,
        },
        style,
      ]}
    >
      <LinearGradient
        colors={["rgba(255,255,255,0.75)", "rgba(236,72,140,0.45)", "rgba(255,255,255,0.25)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[{ borderRadius: radius + 1, padding: 1 }, fill ? { flex: 1 } : null]}
      >
        <View
          style={[
            { borderRadius: radius, overflow: "hidden", backgroundColor: "rgba(12,8,22,0.25)" },
            fill ? { flex: 1 } : null,
          ]}
        >
          <BlurView intensity={40} tint="dark" style={FILL} />
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(255,255,255,0.2)", "rgba(255,255,255,0.04)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={FILL}
          />
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.55)" }} />
          {children}
        </View>
      </LinearGradient>
    </View>
  );
}

/** A round glass button with one icon. `active` is a toggle that is on: the icon takes the accent and glows. */
export function GlassIconButton({
  icon,
  label,
  onPress,
  size = 46,
  iconSize = 24,
  active,
  accent = "#FF3B5C",
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  size?: number;
  iconSize?: number;
  active?: boolean;
  accent?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      hitSlop={6}
      onPress={onPress}
      style={{ width: size, height: size }}
    >
      <GlassSurface radius={size / 2} fill glow={active ? accent : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icon} size={iconSize} color={active ? accent : "#FFFFFF"} />
        </View>
      </GlassSurface>
    </Pressable>
  );
}
