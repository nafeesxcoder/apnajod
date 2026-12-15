import { useRef, useState } from "react";
import { Animated, Easing, FlatList, Image, Pressable, Text, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";

import type { SocialUser } from "../../../api/socialApi";
import { fonts, palette } from "../../../theme";
import { PressScale } from "../../../components/motion";
import { OnlineDot } from "../OnlineDot";

/** A member on Find People's Discover: who they are, plus what helps you decide. */
export type FindPerson = SocialUser & {
  age?: number;
  city?: string;
  profession?: string;
  verified?: boolean;
  boosted?: boolean;
  gun?: { score: number; max: number } | null;
};

/**
 * One member on Discover: a big photo with name, age, city, verified tick and
 * Gun Milan, and Pass, Super Like and Like right on the card. A like pops a
 * heart; a decision fades the card away.
 */
export function DiscoverCard({
  user,
  online,
  onOpen,
  onLike,
  onPass,
  onSuperLike,
  onGone,
  big,
  height,
}: {
  /** The slider's large card (else the small grid card). */
  big?: boolean;
  /** The card's height (the slider fits it to the screen). */
  height?: number;
  user: FindPerson;
  online: boolean;
  onOpen: () => void;
  /** Resolves true when the like went through (false: not sent, e.g. no likes left). */
  onLike: () => Promise<boolean>;
  onPass: () => Promise<void>;
  onSuperLike?: () => void;
  onGone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const leave = useRef(new Animated.Value(1)).current;
  const heart = useRef(new Animated.Value(0)).current;

  const fadeAway = (dx: number) =>
    Animated.timing(leave, { toValue: 0, duration: 260, delay: dx > 0 ? 380 : 0, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(
      () => onGone(),
    );

  const like = async () => {
    if (busy) return;
    setBusy(true);
    heart.setValue(0);
    Animated.spring(heart, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
    const sent = await onLike().catch(() => false);
    if (sent) {
      fadeAway(1);
      return;
    }
    Animated.timing(heart, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    setBusy(false);
  };

  const pass = async () => {
    if (busy) return;
    setBusy(true);
    fadeAway(-1);
    await onPass().catch(() => undefined);
  };

  const cardMotion = {
    opacity: leave,
    transform: [{ scale: leave.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
  };
  const heartMotion = {
    opacity: heart,
    transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
  };
  const title = [user.name, user.age ? String(user.age) : ""].filter(Boolean).join(", ");

  return (
    <Animated.View style={[{ height: height ?? (big ? 370 : 290), borderRadius: big ? 28 : 22, overflow: "hidden", backgroundColor: palette.paperSand }, cardMotion]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${user.name}`} onPress={onOpen} style={{ flex: 1 }}>
        {user.avatarUrl ? (
          <Image source={{ uri: user.avatarUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 64, color: palette.crimson }}>
              {(user.name || "?").slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}
        <LinearGradient
          colors={["rgba(0,0,0,0)", "rgba(20,10,30,0.55)", "rgba(20,10,30,0.92)"]}
          locations={[0, 0.45, 1]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: big ? 210 : 170 }}
        />
      </Pressable>

      {online && !big && <OnlineDot size={14} inset={10} />}
      {/* Online now: said on the big card, where it helps you pick. */}
      {online && big ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: "rgba(20,10,30,0.6)",
          }}
        >
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E" }} />
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: "#FFFFFF" }}>Active now</Text>
        </View>
      ) : null}

      {/* Top right: Gun Milan, or a boost. */}
      <View style={{ position: "absolute", top: 10, right: 10, gap: 6, alignItems: "flex-end" }} pointerEvents="none">
        {user.gun ? (
          <Badge icon="planet" color="#FFD27A" text={`${user.gun.score}/${user.gun.max}`} />
        ) : null}
        {user.boosted ? <Badge icon="flash" color="#FFD27A" text="Boosted" /> : null}
      </View>

      {/* The heart that pops on a like. */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 70, alignItems: "center", justifyContent: "center" }, heartMotion]}
      >
        <Ionicons name="heart" size={big ? 130 : 86} color="#FF4D7D" />
      </Animated.View>

      {/* Name and the three choices. */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: big ? 16 : 10, gap: big ? 14 : 8 }} pointerEvents="box-none">
        <View pointerEvents="none">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.display, fontSize: big ? 27 : 17, color: "#FFFFFF" }}>
              {title}
            </Text>
            {user.verified ? <Ionicons name="checkmark-circle" size={big ? 22 : 15} color="#4FC3F7" /> : null}
          </View>
          {user.city || user.profession ? (
            <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: big ? 14 : 11.5, color: "rgba(255,255,255,0.85)" }}>
              {[user.city, user.profession].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: big ? "center" : "space-between", gap: big ? 64 : 0 }}>
          <RoundButton label={`Pass on ${user.name}`} onPress={() => void pass()} size={big ? 58 : 38} bg="rgba(255,255,255,0.95)">
            <Ionicons name="close" size={big ? 30 : 21} color="#E5484D" />
          </RoundButton>
          {onSuperLike && !big ? (
            <RoundButton label={`Super Like ${user.name}`} onPress={onSuperLike} size={34} bg="rgba(255,255,255,0.95)">
              <Ionicons name="star" size={17} color="#3B82F6" />
            </RoundButton>
          ) : null}
          {/* Hold the heart for a Super Like. */}
          <RoundButton
            label={`Like ${user.name}`}
            onPress={() => void like()}
            onLongPress={onSuperLike}
            size={big ? 68 : 44}
            gradient
          >
            <Ionicons name="heart" size={big ? 34 : 22} color="#FFFFFF" />
          </RoundButton>
        </View>
      </View>
    </Animated.View>
  );
}

function Badge({ icon, color, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; text: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: "rgba(20,10,30,0.6)",
      }}
    >
      <Ionicons name={icon} size={11} color={color} />
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 11, color: "#FFFFFF" }}>{text}</Text>
    </View>
  );
}

function RoundButton({
  label,
  onPress,
  onLongPress,
  size,
  bg,
  gradient,
  children,
}: {
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  size: number;
  bg?: string;
  gradient?: boolean;
  children: React.ReactNode;
}) {
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      hitSlop={6}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg ?? "transparent",
        shadowColor: "#000",
        shadowOpacity: 0.25,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 3 },
        elevation: 4,
      }}
    >
      {gradient ? (
        <LinearGradient
          colors={["#FF5C8A", "#E0457B", "#B0245F"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      ) : null}
      {children}
    </PressScale>
  );
}

/**
 * Discover as a slider: one big card at a time with the next one peeking in, swiped
 * back and forth with a finger. A like or pass takes the card out and the next one
 * slides into its place.
 */
export function SwipeDeck({
  users,
  online,
  sidePadding,
  onOpen,
  onLike,
  onPass,
  onSuperLike,
  onGone,
  extras,
  hint,
  cardHeight,
}: {
  /** How tall each card is. */
  cardHeight?: number;
  /** Shown on the right of the "1 / 8" line (likes left, Boost). */
  extras?: React.ReactNode;
  /** A line under the cards (how to Super Like). */
  hint?: string;
  users: FindPerson[];
  online: Record<string, boolean>;
  /** The screen's own side padding: the slider runs edge to edge past it. */
  sidePadding: number;
  onOpen: (userId: string) => void;
  onLike: (user: FindPerson) => Promise<boolean>;
  onPass: (user: FindPerson) => Promise<void>;
  onSuperLike?: (user: FindPerson) => void;
  onGone: (userId: string) => void;
}) {
  const { width } = useWindowDimensions();
  const gap = 12;
  // The slider's own width, measured once laid out; before that, the screen's.
  const [viewW, setViewW] = useState(0);
  const inner = viewW || Math.min(width, 720);
  // A card a little narrower than the slider, centred, so the next card shows on each side:
  // that tells the member there is more to swipe to, and the card sits where a thumb rests.
  const cardWidth = Math.round(inner * 0.84);
  const centre = Math.max(0, (inner - cardWidth) / 2);
  // Which card is in front: follows the swipes, and the Back and Next buttons move it.
  const listRef = useRef<FlatList<FindPerson>>(null);
  const [index, setIndex] = useState(0);
  const last = Math.max(0, users.length - 1);
  const current = Math.min(index, last);
  const goTo = (to: number) => {
    const target = Math.max(0, Math.min(last, to));
    setIndex(target);
    listRef.current?.scrollToOffset({ offset: target * (cardWidth + gap), animated: true });
  };

  return (
    <View style={{ marginHorizontal: -sidePadding }}>
      {extras ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: sidePadding, marginBottom: 10 }}>
          {extras}
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={users}
        horizontal
        keyExtractor={(u) => u.userId}
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / (cardWidth + gap)))}
        // Each swipe lands on one card, centred; a short flick moves one card, never two.
        snapToInterval={cardWidth + gap}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        scrollEventThrottle={16}
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingHorizontal: centre, gap }}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth }}>
            <DiscoverCard
              big
              height={cardHeight}
              user={item}
              online={!!online[item.userId]}
              onOpen={() => onOpen(item.userId)}
              onLike={() => onLike(item)}
              onPass={() => onPass(item)}
              onSuperLike={onSuperLike ? () => onSuperLike(item) : undefined}
              onGone={() => onGone(item.userId)}
            />
          </View>
        )}
      />
      {users.length > 1 && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: sidePadding + 12, marginTop: 14 }}>
          <NavButton label="Back" icon="chevron-back" disabled={current <= 0} onPress={() => goTo(current - 1)} />
          <NavButton label="Next" icon="chevron-forward" after primary disabled={current >= last} onPress={() => goTo(current + 1)} />
        </View>
      )}
      {hint ? (
        <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, textAlign: "center", marginTop: 10, paddingHorizontal: sidePadding }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Back and Next under the slider, as glass pills: Back is frosted white, Next is a
 * pink-to-violet glass with a shine on top. Greyed out at the first or last card.
 */
function NavButton({
  label,
  icon,
  after,
  primary,
  disabled,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** The icon comes after the label (Next). */
  after?: boolean;
  /** The filled glass one (Next). */
  primary?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const ink = primary ? "#FFFFFF" : palette.navy;
  const iconNode = <Ionicons name={icon} size={18} color={ink} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minWidth: 138,
        height: 50,
        borderRadius: 25,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: primary ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.95)",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 22,
        opacity: disabled ? 0.45 : 1,
        shadowColor: primary ? "#B0245F" : "#1E1B4B",
        shadowOpacity: 0.2,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 4,
      }}
    >
      <LinearGradient
        colors={primary ? ["#EC5C92", "#B0245F", "#7C3AED"] : ["rgba(255,255,255,0.95)", "rgba(255,255,255,0.55)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      {/* The shine across the top half, which is what makes it read as glass. */}
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 25, backgroundColor: "rgba(255,255,255,0.22)" }}
      />
      {!after && iconNode}
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14.5, letterSpacing: 0.3, color: ink }}>{label}</Text>
      {after && iconNode}
    </Pressable>
  );
}
