import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * How tall the keyboard is right now (0 when it is hidden). A sheet that makes
 * room for the keyboard by padding its bottom needs this: its top is pushed
 * off the screen otherwise. The web handles the keyboard itself, so it is 0 there.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) =>
      setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
