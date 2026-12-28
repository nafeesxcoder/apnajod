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
  /** The call is over: the app stops showing over the lock screen (missing on builds before v13). */
  releaseLockScreen?(): void;
  /** The phone is locked now (missing on older builds: a call then shows as a card, not the whole screen). */
  isDeviceLocked?(): boolean;
  /** The screen stays lit while a call rings (missing on builds before v24). */
  keepScreenOn?(on: boolean): void;
  /** "Show on Lock screen" (Xiaomi, Vivo) and Autostart (Xiaomi); true where the phone has none or does not say (missing before v24). */
  canShowOnLockScreen?(): boolean;
  canAutostart?(): boolean;
  openLockScreenSettings?(): boolean;
  /** Chat pushes come as data only and get a Reply box (missing on builds before v24). */
  supportsChatReply?(): boolean;
};

export const callRinger: CallRingerModule | null =
  Platform.OS === "android" ? requireOptionalNativeModule<CallRingerModule>("CallRinger") : null;
