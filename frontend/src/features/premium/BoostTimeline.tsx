import { useEffect, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";

import { fonts } from "../../theme";
import { serverDate } from "../../domain/serverTime";

const LINE = 4;

/** The seconds left on a boost, ticking every second (0 once it is over). */
export function useBoostSecondsLeft(endsAt: string | null | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  const ends = endsAt ? serverDate(endsAt).getTime() : 0;
  const running = ends > now;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return running ? Math.ceil((ends - now) / 1000) : 0;
}

/** "23:41". */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * A card with a line running round its four edges while a boost is on: full when
 * it starts, shrinking clockwise from the top left until the 30 minutes are up.
 */
export function BoostTimeline({
  secondsLeft,
  totalSeconds,
  color,
  children,
}: {
  secondsLeft: number;
  totalSeconds: number;
  color: string;
  children: ReactNode;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
  };
  const share = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const { w, h } = size;
  const perimeter = 2 * (w + h);
  let left = share * perimeter;
  // Clockwise from the top left: top, right, bottom (right to left), left (bottom to top).
  const take = (edge: number) => {
    const part = Math.max(0, Math.min(edge, left));
    left -= part;
    return part;
  };
  const top = take(w);
  const right = take(h);
  const bottom = take(w);
  const side = take(h);
  const on = secondsLeft > 0 && w > 0;

  return (
    <View onLayout={onLayout} style={{ position: "relative" }}>
      {children}
      {on && (
        // Clipped to the card's round corners, so the line reads as its border.
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18, overflow: "hidden" }}>
          {/* The faint track all the way round. */}
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: LINE, borderColor: `${color}22`, borderRadius: 18 }} />
          <View style={{ position: "absolute", top: 0, left: 0, width: top, height: LINE, backgroundColor: color }} />
          <View style={{ position: "absolute", top: 0, right: 0, width: LINE, height: right, backgroundColor: color }} />
          <View style={{ position: "absolute", bottom: 0, right: 0, width: bottom, height: LINE, backgroundColor: color }} />
          <View style={{ position: "absolute", bottom: 0, left: 0, width: LINE, height: side, backgroundColor: color }} />
        </View>
      )}
    </View>
  );
}

/** The big "23:41 left" in the card while a boost runs. */
export function BoostClock({ secondsLeft, color }: { secondsLeft: number; color: string }) {
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 34, color }}>{clock(secondsLeft)}</Text>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color }}>Boost live · you are shown first</Text>
    </View>
  );
}
