import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

/**
 * Calls ring like WhatsApp: the phone's own ringtone at the phone's ring volume
 * (Android). Null where the native part is missing (the web, iPhone, or an app
 * build from before it), so callers fall back.
 */
type CallRingerModule = {
  startRing(): void;
  stopRing(): void;
  canUseFullScreen(): boolean;
  openFullScreenSettings(): boolean;
  manufacturer(): string;
  openAutostartSettings(): boolean;
};

export const callRinger: CallRingerModule | null =
  Platform.OS === "android" ? requireOptionalNativeModule<CallRingerModule>("CallRinger") : null;
