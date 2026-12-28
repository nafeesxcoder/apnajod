const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withAppBuildGradle, withDangerousMod, withMainActivity } = require("@expo/config-plugins");

const SOURCE = path.join(__dirname, "callScreen");
const FILES = ["CallMessagingService.kt", "ChatReplyReceiver.kt"];
const EXPO_SERVICE = "expo.modules.notifications.service.ExpoFirebaseMessagingService";
// Expo's messaging service extends Firebase's, and expo-notifications keeps Firebase
// as a private dependency, so the app has to compile against it directly.
const FIREBASE_MESSAGING = "com.google.firebase:firebase-messaging:25.0.1";

const LOCK = "expo.modules.callringer.CallScreenLock";

/** MainActivity, letting a call show over the lock screen (when it opens, and on a new link). */
function addCallLock(source) {
  const onNewIntent = [
    "",
    "",
    "  override fun onNewIntent(intent: android.content.Intent) {",
    `    ${LOCK}.apply(this, intent)`,
    "    super.onNewIntent(intent)",
    "  }",
  ].join("\n");
  return source
    .replace(/(\n(\s*)super\.onCreate\()/, `\n$2${LOCK}.apply(this, intent)$1`)
    .replace(/(\n\s*\/\*\*\s*\n\s*\* Returns the name of the main component|\n\s*override fun getMainComponentName)/, `${onNewIntent}$1`);
}

/**
 * Incoming calls on Android, like WhatsApp. A call comes as data only: our messaging
 * service rings the phone's ringtone and shows the call, even with the app closed.
 * Tapping it, or the full screen, opens the app on its own call screen (shown over
 * the lock screen). Every other message still goes to Expo's service as before.
 */
module.exports = function withCallScreen(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$["xmlns:tools"] = manifest.$["xmlns:tools"] || "http://schemas.android.com/tools";

    const perms = (manifest["uses-permission"] = manifest["uses-permission"] || []);
    if (!perms.some((p) => p.$ && p.$["android:name"] === "android.permission.USE_FULL_SCREEN_INTENT")) {
      perms.push({ $: { "android:name": "android.permission.USE_FULL_SCREEN_INTENT" } });
    }

    const app = manifest.application[0];
    // Ours is added again on every prebuild, so drop the entry from the last one first.
    app.service = (app.service || []).filter(
      (s) => !(s.$ && [EXPO_SERVICE, ".CallMessagingService"].includes(s.$["android:name"])),
    );
    // Expo's messaging service is replaced by ours, which extends it.
    app.service.push({ $: { "android:name": EXPO_SERVICE, "tools:node": "remove" } });
    app.service.push({
      $: { "android:name": ".CallMessagingService", "android:exported": "true" },
      "intent-filter": [{ action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] }],
    });

    // Expo sends notification answers to the receiver with the highest priority: ours, which
    // extends Expo's and sends a chat reply itself, so it works with the app closed too.
    app.receiver = (app.receiver || []).filter((r) => !(r.$ && r.$["android:name"] === ".ChatReplyReceiver"));
    app.receiver.push({
      $: { "android:name": ".ChatReplyReceiver", "android:exported": "false" },
      "intent-filter": [
        { $: { "android:priority": "1" }, action: [{ $: { "android:name": "expo.modules.notifications.NOTIFICATION_EVENT" } }] },
      ],
    });

    // The old native call screen is gone: the app's own call screen shows the call.
    app.activity = (app.activity || []).filter((a) => !(a.$ && a.$["android:name"] === ".IncomingCallActivity"));
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== "groovy") return cfg;
    const source = cfg.modResults.contents;
    if (source.includes(FIREBASE_MESSAGING)) return cfg;
    cfg.modResults.contents = source.replace(
      /\ndependencies\s*\{/,
      `\ndependencies {\n    implementation '${FIREBASE_MESSAGING}'`,
    );
    return cfg;
  });

  // The app's main screen shows over the lock screen when a call opens it.
  config = withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== "kt" || cfg.modResults.contents.includes(LOCK)) return cfg;
    cfg.modResults.contents = addCallLock(cfg.modResults.contents);
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    (cfg) => {
      const packageName = cfg.android && cfg.android.package;
      if (!packageName) return cfg;
      const dir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "java", ...packageName.split("."));
      fs.mkdirSync(dir, { recursive: true });
      // An app made before still has the old call screen's file: it would no longer build.
      fs.rmSync(path.join(dir, "IncomingCallActivity.kt"), { force: true });
      for (const file of FILES) {
        const text = fs.readFileSync(path.join(SOURCE, file), "utf8").replace(/__PACKAGE__/g, packageName);
        fs.writeFileSync(path.join(dir, file), text);
      }
      return cfg;
    },
  ]);

  return config;
};

module.exports.addCallLock = addCallLock;
