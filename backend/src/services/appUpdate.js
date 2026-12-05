const fs = require("fs");
const path = require("path");

/**
 * The app's update popup. The newest Android version code comes from the app's
 * own app.json in this repo (the versionCode the last AAB was built with), so a
 * new release only needs a backend deploy, not a number edited by hand.
 * APP_LATEST_VERSION_CODE in the environment wins, to hold it back or push it.
 * An installed version below it is told there is an update, with the Play link.
 */
const FALLBACK_LATEST = 7;
/** An installed version below this must update before it can use the app. */
const MIN_VERSION_CODE = 1;
const STORE_URL = "https://play.google.com/store/apps/details?id=com.apnajoda.app";
const APP_JSON = path.join(__dirname, "..", "..", "..", "frontend", "app.json");
const WHATS_NEW = path.join(__dirname, "..", "config", "whatsNew.json");

/**
 * "What's new" in the newest version, shown in the update popup: edit
 * src/config/whatsNew.json with each release (icon = an Ionicons name, title, text)
 * and deploy; no new app build is needed. At most 12 lines; bad lines are skipped.
 */
function whatsNew(readFile = () => fs.readFileSync(WHATS_NEW, "utf8")) {
  try {
    const list = JSON.parse(readFile());
    if (!Array.isArray(list)) return [];
    return list
      .filter((n) => n && typeof n.title === "string" && n.title.trim())
      .slice(0, 12)
      .map((n) => ({ icon: typeof n.icon === "string" ? n.icon : "sparkles", title: n.title.trim(), text: typeof n.text === "string" ? n.text : "" }));
  } catch {
    return [];
  }
}

/** The newest version code: the environment's, else app.json's, else the fallback. */
function latestVersionCode(env = process.env, readAppJson = () => fs.readFileSync(APP_JSON, "utf8")) {
  const fromEnv = Number(env.APP_LATEST_VERSION_CODE);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  try {
    const code = Number(JSON.parse(readAppJson())?.expo?.android?.versionCode);
    if (Number.isInteger(code) && code > 0) return code;
  } catch {
    // No app.json here (a backend-only copy): use the fallback.
  }
  return FALLBACK_LATEST;
}

// Read once at start: a deploy restarts the server after pulling the new app.json.
const LATEST_VERSION_CODE = latestVersionCode();

/** What an installed version (its Android version code) should be told. */
function updateFor(installedCode, latest = LATEST_VERSION_CODE) {
  const code = Number(installedCode);
  let update = "none";
  if (Number.isFinite(code) && code > 0) {
    if (code < MIN_VERSION_CODE) update = "required";
    else if (code < latest) update = "optional";
  }
  return { update, latest, storeUrl: STORE_URL, notes: update === "none" ? [] : whatsNew() };
}

module.exports = { updateFor, latestVersionCode, whatsNew, LATEST_VERSION_CODE, MIN_VERSION_CODE, STORE_URL };
