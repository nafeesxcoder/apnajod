import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const ringer = "modules/call-ringer/android/src/main/java/expo/modules/callringer/";
// The plugin needs Expo's config tools only when it runs; its MainActivity helper is plain text work.
const loadPlugin = (): { addCallLock: (source: string) => string } => {
  const source = read("plugins/withCallScreen.js");
  const module = { exports: {} as Record<string, unknown> };
  const fakeRequire = (name: string) => (name === "@expo/config-plugins" ? {} : require(name));
  new Function("module", "require", "__dirname", source)(module, fakeRequire, join(root, "plugins"));
  return module.exports as { addCallLock: (source: string) => string };
};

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
    expect(read(ringer + "CallNotification.kt")).toContain('CallScreenLock.openApp(context, fields, "accept", 2)');
    expect(read("modules/call-ringer/android/src/main/AndroidManifest.xml")).toContain('android:foregroundServiceType="shortService"');
  });

  it("Decline tells the server from the notification, without opening the app", () => {
    const decline = read(ringer + "CallDecline.kt");
    expect(decline).toContain('connection.requestMethod = "POST"');
    expect(decline).toContain("PendingIntent.getBroadcast(");
    const receiver = read(ringer + "CallDeclineReceiver.kt");
    expect(receiver).toContain("goAsync()");
    expect(receiver).toContain("CallRingService.stop(context)");
    expect(receiver).toContain("CallDecline.send(url, key)");
    expect(read(ringer + "CallNotification.kt")).toContain("CallDecline.action(context, fields, 1)");
    expect(read("modules/call-ringer/android/src/main/AndroidManifest.xml")).toContain('android:name="expo.modules.callringer.CallDeclineReceiver"');
  });

  it("the call is a normal notification that pops up; the foreground placeholder stays hidden", () => {
    const service = read(ringer + "CallRingService.kt");
    // A foreground notification never pops up and cannot take the full screen, so the call is posted on its own.
    expect(service).toContain("notify(CALL_NOTIFICATION_ID, buildCallNotification(call))");
    expect(service).toContain("startForeground(NOTIFICATION_ID, buildPlaceholder()");
    expect(service).toContain("NotificationManager.IMPORTANCE_MIN");
    expect(service).not.toContain("setSilent(true)");
    expect(service).toContain("manager.cancel(CALL_NOTIFICATION_ID)");
  });

  it("the call notification opens the app on its own call screen, not a separate native one", () => {
    const service = read(ringer + "CallRingService.kt");
    expect(service).toContain("CallNotification.build(this, fieldsOf(call))");
    expect(read(ringer + "CallNotification.kt")).toContain('CallScreenLock.openApp(context, fields, "ring", 0)');
    expect(service).not.toContain("IncomingCallActivity");
    const push = read("plugins/callScreen/CallMessagingService.kt");
    expect(push).toContain("CallNotification.build(this, data)");
    expect(push).not.toContain("IncomingCallActivity");
    const plugin = read("plugins/withCallScreen.js");
    expect(plugin).toContain('const FILES = ["CallMessagingService.kt", "ChatReplyReceiver.kt"];');
    expect(plugin).not.toContain('"android:name": ".IncomingCallActivity",');
    // The app shows over the lock screen while the call is on, and lets go after.
    const lock = read(ringer + "CallScreenLock.kt");
    expect(lock).toContain("activity.setShowWhenLocked(on)");
    expect(read("src/features/chat/IncomingCallHost.tsx")).toContain("hadCallRef.current = false;\n    callRinger?.releaseLockScreen?.();");
  });

  it("MainActivity lets a call show over the lock screen, when it opens and on a new link", () => {
    const { addCallLock } = loadPlugin();
    const main = [
      "class MainActivity : ReactActivity() {",
      "  override fun onCreate(savedInstanceState: Bundle?) {",
      "    setTheme(R.style.AppTheme);",
      "    super.onCreate(null)",
      "  }",
      "",
      "  override fun getMainComponentName(): String = \"main\"",
      "}",
    ].join("\n");
    const out = addCallLock(main);
    expect(out).toContain("    expo.modules.callringer.CallScreenLock.apply(this, intent)\n    super.onCreate(null)");
    expect(out).toContain("  override fun onNewIntent(intent: android.content.Intent) {");
    expect(out.indexOf("onNewIntent")).toBeLessThan(out.indexOf("getMainComponentName"));
  });

  it("the app opens on the call from the link: ring shows it, accept picks up, decline turns it down", () => {
    const push = read("src/app/push/nativePush.native.ts");
    expect(push).toContain('autoAccept: call.action === "accept",');
    expect(push).toContain('if (call.action === "decline") {');
  });

  it("the open app rings through the same native ringer, falling back where it is missing", () => {
    const host = read("src/features/chat/IncomingCallHost.tsx");
    expect(host).toContain("callRinger.startRing();");
    expect(host).toContain("return () => callRinger?.stopRing();");
    expect(read("modules/call-ringer/index.ts")).toContain('requireOptionalNativeModule<CallRingerModule>("CallRinger")');
  });
});

describe("a volume key or the power key silences a ringing call, the notification stays", () => {
  it("the ringer watches the volume and the screen while it rings, and stops the sound on either", () => {
    const code = read(ringer + "Ringer.kt");
    expect(code).toContain('private const val VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"');
    expect(code).toContain("watchButtons(app)");
    expect(code).not.toContain("watchVolume");
    expect(code).toContain('VOLUME_CHANGED -> if (ringVolumeChanged(intent)) silence("volume key")');
    expect(code).toContain('Intent.ACTION_SCREEN_OFF -> silence("screen off")');
    expect(code).toContain('Intent.ACTION_SCREEN_ON -> if (SystemClock.elapsedRealtime() - ringingSince > SCREEN_ON_GRACE_MS) silence("screen on")');
    expect(code).toContain("addAction(Intent.ACTION_SCREEN_OFF)");
    expect(code).toContain("fun silence(reason: String) {");
  });

  it("only the ring volume itself silences a call: a media or notification volume change does not", () => {
    const code = read(ringer + "Ringer.kt");
    const body = code.slice(code.indexOf("private fun ringVolumeChanged"), code.indexOf("private fun unwatchButtons"));
    expect(body).toContain("EXTRA_VOLUME_STREAM_TYPE, -1) != AudioManager.STREAM_RING) return false");
    expect(body).toContain("EXTRA_VOLUME_STREAM_VALUE");
    expect(body).toContain("EXTRA_PREV_VOLUME_STREAM_VALUE");
  });

  it("silencing leaves the call notification alone: only the sound and buzz stop", () => {
    const code = read(ringer + "Ringer.kt");
    const body = code.slice(code.indexOf("fun silence(reason: String) {"), code.indexOf("fun silence(reason: String) {") + 160);
    expect(body).toContain("stop()");
    expect(body).not.toContain("NotificationManager");
    expect(read(ringer + "CallRingService.kt")).toContain("setOngoing(true)");
  });

  it("asks once, on Android 14 and later, for full-screen calls so the screen lights up on the lock screen", () => {
    const prompt = read("src/features/app/FullScreenCallPrompt.tsx");
    expect(prompt).toContain('if (!callRinger.canUseFullScreen()) missing.push("fullScreen");');
    expect(prompt).toContain("apnajoda.callswitches.asked");
    expect(read("src/app/MilaanApp.tsx")).toContain("<FullScreenCallPrompt />");
  });

  it("asks for Xiaomi's own lock screen and Autostart switches, and never on a build or phone without them", () => {
    const prompt = read("src/features/app/FullScreenCallPrompt.tsx");
    expect(prompt).toContain('if (callRinger.canShowOnLockScreen?.() === false) missing.push("lockScreen");');
    expect(prompt).toContain('if (callRinger.canAutostart?.() === false || UNREADABLE_AUTOSTART.includes(callRinger.manufacturer())) missing.push("autostart");');
    // Oppo, Realme, OnePlus and Vivo do not say whether Autostart is on.
    expect(prompt).toContain('["oppo", "realme", "oneplus", "vivo", "huawei", "honor"]');
    // Asked once ever: marked as soon as it is shown.
    expect(prompt).toContain("if (asked || !first) {");
    const native = read("modules/call-ringer/android/src/main/java/expo/modules/callringer/PhoneMakerPermissions.kt");
    expect(native).toContain('if (!Build.MANUFACTURER.equals("xiaomi", ignoreCase = true)) return true');
  });

  it("the screen stays lit while a call rings over the lock screen, and no longer than that", () => {
    const lock = read("modules/call-ringer/android/src/main/java/expo/modules/callringer/CallScreenLock.kt");
    expect(lock).toContain("FLAG_KEEP_SCREEN_ON");
    const host = read("src/features/chat/IncomingCallHost.tsx");
    expect(host).toContain("callRinger?.keepScreenOn?.(true);");
    expect(host).toContain("return () => callRinger?.keepScreenOn?.(false);");
  });
});
