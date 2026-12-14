const { query } = require("../config/db");
const { latestVersionCode, whatsNew } = require("./appUpdate");

/**
 * Tells every member, once, when a newer app version is out: a push with what is new.
 *
 * The newest version code is the one the update popup uses (APP_LATEST_VERSION_CODE, else
 * the app's own versionCode). When it goes above the last version announced, that release's
 * lines from whatsNew.json go out to every phone with the app. The version is recorded
 * before anything is sent, so a restart or a second server never sends it twice.
 */
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const PAGE = 500;
const CHUNK = 100;

/** The push text: the first few feature titles, and how many more there are. */
function announcementText(lines) {
  const titles = lines.map((line) => line.title);
  const shown = titles.slice(0, 3);
  const more = titles.length - shown.length;
  return {
    title: "New in Apnajoda",
    body: more > 0 ? `${shown.join(" · ")} and ${more} more` : shown.join(" · "),
  };
}

/** One batch of Expo messages. Phones that no longer have the app are forgotten. */
async function sendBatch(rows, payload, run, fetchImpl) {
  const messages = rows.map((row) => ({
    to: row.token,
    title: payload.title,
    body: payload.body,
    data: payload.data,
    sound: "default",
    priority: "default",
    channelId: "default",
  }));
  let result = {};
  try {
    const response = await fetchImpl(EXPO_PUSH_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15000),
    });
    result = await response.json().catch(() => ({}));
  } catch (error) {
    console.log(`[VERSION ANNOUNCE] a batch failed: ${error.message}`);
    return 0;
  }
  const tickets = Array.isArray(result.data) ? result.data : [];
  const gone = tickets
    .map((ticket, index) => (ticket?.details?.error === "DeviceNotRegistered" ? rows[index]?.token : null))
    .filter(Boolean);
  if (gone.length) {
    await run(`DELETE FROM device_push_tokens WHERE token IN (${gone.map(() => "?").join(", ")})`, gone);
  }
  return tickets.filter((ticket) => ticket?.status === "ok").length;
}

/**
 * Sends the announcement if the latest version is newer than the last one announced.
 * deps are for tests; the server passes none.
 */
async function announceNewRelease(deps = {}) {
  const run = deps.query || query;
  const fetchImpl = deps.fetchImpl || fetch;
  const latest = deps.latest ?? latestVersionCode();

  const last = Number((await run("SELECT COALESCE(MAX(version_code), 0) AS last FROM app_version_announcements"))[0]?.last) || 0;
  if (!(latest > last)) return { sent: 0, reason: "no newer version" };

  const lines = whatsNew(deps.readFile, last, latest);
  if (!lines.length) return { sent: 0, reason: `no what's new text for ${latest}` };

  // Claim the version first: if another server or a restart already did it, stop here.
  const claim = await run("INSERT IGNORE INTO app_version_announcements (version_code) VALUES (?)", [latest]);
  if (claim.affectedRows !== 1) return { sent: 0, reason: `already announced ${latest}` };

  const payload = { ...announcementText(lines), data: { type: "app_update", versionCode: latest } };
  let sent = 0;
  let after = "";
  for (;;) {
    const page = await run(`SELECT token FROM device_push_tokens WHERE token > ? ORDER BY token LIMIT ${PAGE}`, [after]);
    if (!page.length) break;
    for (let index = 0; index < page.length; index += CHUNK) {
      sent += await sendBatch(page.slice(index, index + CHUNK), payload, run, fetchImpl);
    }
    after = page[page.length - 1].token;
    if (page.length < PAGE) break;
  }
  return { sent, reason: `version ${latest} announced to ${sent} phones` };
}

/** Checks once, shortly after the server starts (a deploy restarts it, so a new version is seen then). */
function start() {
  const timer = setTimeout(() => {
    announceNewRelease()
      .then((result) => console.log(`[VERSION ANNOUNCE] ${result.reason}`))
      .catch((error) => console.log(`[VERSION ANNOUNCE FAILED] ${error.message}`));
  }, 20000);
  timer.unref?.();
}

module.exports = { announceNewRelease, announcementText, start };
