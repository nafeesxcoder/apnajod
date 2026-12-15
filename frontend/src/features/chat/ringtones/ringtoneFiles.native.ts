/**
 * Android: a call rings with the phone's own ringtone (the native call service),
 * so the app does not bundle the call ringtone files. The web build keeps them
 * (ringtoneFiles.ts). Playing one of these on Android is a no-op: the player is
 * created inside a try block.
 */
export const RINGTONE_FILES: Record<string, number> = {};
