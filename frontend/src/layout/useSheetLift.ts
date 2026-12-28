import { useWindowDimensions } from "react-native";

import { useKeyboardHeight } from "./useKeyboardHeight";

/**
 * Style for a bottom sheet in a Modal that holds a text box, so the keyboard does not cover it.
 *
 * The app draws edge-to-edge, so Android no longer shrinks a Modal's window for the keyboard:
 * a sheet pinned to the bottom stayed under the keyboard, and only its top edge showed above it
 * (the Edit message sheet in chat). The sheet rises by the keyboard's height, and while the keyboard
 * is up it is capped to the space left above it, so its title is not pushed off the top.
 * Nothing changes while the keyboard is hidden, or on the web, where the keyboard height is 0.
 */
export function useSheetLift(): { bottom?: number; maxHeight?: number } {
  const keyboard = useKeyboardHeight();
  const { height } = useWindowDimensions();
  if (!keyboard) return {};
  return { bottom: keyboard, maxHeight: Math.max(0, height - keyboard - 24) };
}
