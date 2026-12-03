import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const ringer = "modules/call-ringer/android/src/main/java/expo/modules/callringer/";

describe("calls ring like WhatsApp: the phone's own ringtone and volume", () => {
  it("plays the phone's default ringtone on the ring stream, silent and vibrate as the phone is set", () => {
    const code = read(ringer + "Ringer.kt");
    expect(code).toContain("RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)");
    expect(code).toContain(".setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)");
    expect(code).toContain("AudioManager.RINGER_MODE_SILENT -> return");
    expect(code).toContain("AudioManager.RINGER_MODE_VIBRATE -> vibrate(app)");
    // No volume of its own: the phone's ring volume decides.
    expect(code).not.toContain("setStreamVolume");
  });

  it("rings with the app closed from the call push, through a short foreground service", () => {
    const push = read("plugins/callScreen/CallMessagingService.kt");
    expect(push).toContain("if (appInFront()) return");
    expect(push).toContain("if (!CallRingService.start(this, call)) {");
    const service = read(ringer + "CallRingService.kt");
    expect(service).toContain("ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE");
    expect(service).toContain('.addAction(0, "Accept", callScreen(call, "accept", 2))');
    expect(read("modules/call-ringer/android/src/main/AndroidManifest.xml")).toContain('android:foregroundServiceType="shortService"');
  });

  it("the call screen stops the ringing and no longer plays a tone of its own", () => {
    const screen = read("plugins/callScreen/IncomingCallActivity.kt");
    expect(screen).toContain("CallRingService.stop(this)");
    expect(screen).not.toContain("MediaPlayer");
  });

  it("the open app rings through the same native ringer, falling back where it is missing", () => {
    const host = read("src/features/chat/IncomingCallHost.tsx");
    expect(host).toContain("callRinger.startRing();");
    expect(host).toContain("return () => callRinger?.stopRing();");
    expect(read("modules/call-ringer/index.ts")).toContain('requireOptionalNativeModule<CallRingerModule>("CallRinger")');
  });
});
