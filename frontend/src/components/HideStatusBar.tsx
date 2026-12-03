/**
 * Hides the phone's status bar (the time, network and battery) while a full-screen
 * story surface is open, so only the app shows.
 *
 * Use the returned value as the Modal's `visible`. A React Native Modal copies the
 * status-bar state onto its own window when it opens, and the bar only hides once
 * the window's insets update. So the bar is hidden first and the Modal opens a
 * moment later. Closing restores the bar.
 */
import { useLayoutEffect, useState } from "react";
import { StatusBar } from "react-native";

const OPEN_AFTER_HIDE_MS = 250;

export function useHiddenStatusBar(visible: boolean): boolean {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    if (!visible) {
      setReady(false);
      return;
    }
    const entry = StatusBar.pushStackEntry({ hidden: true, animated: false });
    const timer = setTimeout(() => setReady(true), OPEN_AFTER_HIDE_MS);
    return () => {
      clearTimeout(timer);
      StatusBar.popStackEntry(entry);
    };
  }, [visible]);
  return visible && ready;
}
