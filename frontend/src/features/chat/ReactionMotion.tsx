import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Pressable, Text, type StyleProp, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useReducedMotion } from "../../components/motion";
import { chatStyles } from "../../theme/appStyles";

const REACTIONS = ["❤️", "😂", "😮", "😢", "🙏", "👍"];

/** One button of the bar: it rises into place a moment after the one before it, and grows under the finger. */
function RisingButton({
  progress,
  index,
  label,
  selected,
  style,
  onPress,
  children,
}: {
  progress: Animated.Value;
  index: number;
  label: string;
  selected?: boolean;
  style: StyleProp<ViewStyle>;
  onPress: () => void;
  children: ReactNode;
}) {
  const press = useRef(new Animated.Value(1)).current;
  const grow = (toValue: number) =>
    Animated.spring(press, { toValue, speed: 40, bounciness: 10, useNativeDriver: true }).start();
  const start = 0.12 + index * 0.08;
  const range = [start, start + 0.26, start + 0.4];
  const scale = progress.interpolate({ inputRange: range, outputRange: [0.2, 1.25, 1], extrapolate: "clamp" });
  const translateY = progress.interpolate({ inputRange: range, outputRange: [26, -5, 0], extrapolate: "clamp" });
  const opacity = progress.interpolate({
    inputRange: [start, start + 0.12],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  return (
    <Animated.View style={{ flexShrink: 1, opacity, transform: [{ translateY }, { scale }, { scale: press }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!selected }}
        onPressIn={() => grow(1.35)}
        onPressOut={() => grow(1)}
        onPress={onPress}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** The reactions over a long-pressed message: the bar opens, then the emoji pop up one after another. */
export function QuickReactionBar({
  position,
  active,
  onReact,
  onMore,
}: {
  position: { left: number; top: number; width: number };
  active?: string | null;
  onReact: (emoji: string) => void;
  onMore: () => void;
}) {
  const bar = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const still = useReducedMotion();
  useEffect(() => {
    if (still) {
      bar.setValue(1);
      progress.setValue(1);
      return;
    }
    const opening = Animated.parallel([
      Animated.spring(bar, { toValue: 1, speed: 22, bounciness: 7, useNativeDriver: true }),
      Animated.timing(progress, { toValue: 1, duration: 520, easing: Easing.linear, useNativeDriver: true }),
    ]);
    opening.start();
    return () => opening.stop();
  }, [bar, progress, still]);
  return (
    <Animated.View
      style={[
        chatStyles.floatReactBar,
        position,
        {
          opacity: bar.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: "clamp" }),
          transform: [{ scale: bar.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
        },
      ]}
    >
      {REACTIONS.map((emoji, index) => (
        <RisingButton
          key={emoji}
          progress={progress}
          index={index}
          label={`React ${emoji}`}
          selected={active === emoji}
          onPress={() => onReact(emoji)}
          style={[chatStyles.floatReactButton, active === emoji && chatStyles.floatReactButtonOn]}
        >
          <Text style={chatStyles.floatReactEmoji}>{emoji}</Text>
        </RisingButton>
      ))}
      <RisingButton
        progress={progress}
        index={REACTIONS.length}
        label="More reactions"
        onPress={onMore}
        style={chatStyles.floatReactMoreButton}
      >
        <Ionicons name="add" size={22} color="#5B5478" />
      </RisingButton>
    </Animated.View>
  );
}

/**
 * The reaction on a message's edge, on its own white pill. It pops when the
 * reaction is new; reactions that were there when the chat opened just show.
 * Always rendered, also without a reaction, so it can tell the two apart.
 */
export function ReactionPill({ emoji, mine }: { emoji?: string; mine: boolean }) {
  const shown = useRef(emoji);
  const scale = useRef(new Animated.Value(1)).current;
  const still = useReducedMotion();
  useEffect(() => {
    if (shown.current === emoji) return;
    shown.current = emoji;
    if (!emoji || still) return;
    scale.setValue(0.2);
    Animated.spring(scale, { toValue: 1, speed: 14, bounciness: 16, useNativeDriver: true }).start();
  }, [emoji, scale, still]);
  if (!emoji) return null;
  return (
    <Animated.View
      style={[chatStyles.reactionPill, mine && chatStyles.reactionPillMine, { transform: [{ scale }] }]}
    >
      <Text style={chatStyles.reactionText}>{emoji}</Text>
    </Animated.View>
  );
}
