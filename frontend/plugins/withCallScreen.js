const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withAppBuildGradle, withDangerousMod, withMainActivity } = require("@expo/config-plugins");

const SOURCE = path.join(__dirname, "callScreen");
const NL = String.fromCharCode(10);
const FILES = ["CallMessagingService.kt", "IncomingCallActivity.kt", "FullScreenCallPrompt.kt"];
const EXPO_SERVICE = "expo.modules.notifications.service.ExpoFirebaseMessagingService";
// Expo's messaging service extends Firebase's, and expo-notifications keeps Firebase
// as a private dependency, so the app has to compile against it directly.
const FIREBASE_MESSAGING = "com.google.firebase:firebase-messaging:25.0.1";

/**
 * A full-screen call screen for Android. A call comes as data only: our messaging
 * service shows the call screen (even with the app closed) and loops the ringtone
 * the person chose. Every other message still goes to Expo's service as before.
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
    app.service = (app.service || []).filter((s) => !(s.$ && s.$["android:name"] === EXPO_SERVICE));
    // Expo's messaging service is replaced by ours, which extends it.
    app.service.push({ $: { "android:name": EXPO_SERVICE, "tools:node": "remove" } });
    app.service.push({
      $: { "android:name": ".CallMessagingService", "android:exported": "true" },
      "intent-filter": [{ action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] }],
    });

    app.activity = app.activity || [];
    app.activity.push({
      $: {
        "android:name": ".IncomingCallActivity",
        "android:exported": "false",
        "android:showWhenLocked": "true",
        "android:turnScreenOn": "true",
        "android:launchMode": "singleTop",
        "android:excludeFromRecents": "true",
        "android:theme": "@android:style/Theme.DeviceDefault.NoActionBar",
      },
    });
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

  // Android 14+: ask once (twice at most) for full-screen calls, which Play does not pre-grant us.
  config = withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== "kt") return cfg;
    const source = cfg.modResults.contents;
    if (source.includes("FullScreenCallPrompt.maybeAsk(this)")) return cfg;
    cfg.modResults.contents = source.replace("super.onCreate(null)", "super.onCreate(null)" + NL + "    FullScreenCallPrompt.maybeAsk(this)");
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    (cfg) => {
      const packageName = cfg.android && cfg.android.package;
      if (!packageName) return cfg;
      const dir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "java", ...packageName.split("."));
      fs.mkdirSync(dir, { recursive: true });
      for (const file of FILES) {
        const text = fs.readFileSync(path.join(SOURCE, file), "utf8").replace(/__PACKAGE__/g, packageName);
        fs.writeFileSync(path.join(dir, file), text);
      }
      return cfg;
    },
  ]);

  return config;
};
