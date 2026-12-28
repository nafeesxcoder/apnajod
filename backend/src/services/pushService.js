const crypto = require("crypto");
const webpush = require("web-push");
const { query } = require("../config/db");
const env = require("../config/env");
const { makeReplyKey } = require("./chatReplyKey");

if (env.push.publicKey && env.push.privateKey) {
  webpush.setVapidDetails(
    env.push.subject,
    env.push.publicKey,
    env.push.privateKey,
  );
}

async function saveSubscription(userId, subscription) {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    const err = new Error("A valid push subscription is required.");
    err.status = 400;
    throw err;
  }
  await query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
    [crypto.randomUUID(), userId, endpoint, p256dh, auth],
  );
  return { ok: true };
}

async function removeSubscription(userId, endpoint) {
  if (!endpoint) return { ok: true };
  await query(
    "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
    [userId, endpoint],
  );
  return { ok: true };
}

/* ---------------- Phone app (Expo push) ---------------- */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/** "ExponentPushToken[...]" / "ExpoPushToken[...]" - what the app gets from Expo. */
function isExpoToken(token) {
  return typeof token === "string" && token.length <= 255 && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);
}

async function saveDeviceToken(userId, token, platform, ringtone, chatReply = false) {
  if (!isExpoToken(token)) {
    const err = new Error("A valid device push token is required.");
    err.status = 400;
    throw err;
  }
  const os = ["android", "ios"].includes(platform) ? platform : "android";
  // One phone, one account: a token moves to whoever signed in last.
  // The ringtone this phone chose for calls (only a known one is kept).
  const ringKey = CALL_RINGTONES.includes(ringtone) ? ringtone : null;
  await query(
    `INSERT INTO device_push_tokens (token, user_id, platform, call_ringtone, chat_reply) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), call_ringtone = VALUES(call_ringtone), chat_reply = VALUES(chat_reply)`,
    [token, userId, os, ringKey, chatReply ? 1 : 0],
  );
  return { ok: true };
}

async function removeDeviceToken(userId, token) {
  if (!token) return { ok: true };
  await query("DELETE FROM device_push_tokens WHERE user_id = ? AND token = ?", [userId, String(token)]);
  return { ok: true };
}

/**
 * The messages Expo's push service takes: title and body shown, the rest
 * (which chat or post it is about) handed to the app when it is tapped.
 */
function expoMessages(tokens, payload) {
  const { title, body, data, ...rest } = payload || {};
  const extra = { ...(data && typeof data === "object" ? data : {}), ...rest };
  const isCall = extra.type === "incoming_call";
  // Android reads the notification category from the data itself, so a call
  // carries categoryId inside data too (that is where Accept, Decline, Reply come from).
  const callData = isCall ? { ...extra, categoryId: "incoming_call" } : extra;
  return tokens.map((to) => {
    // A call with a title, on its call channel with Accept and Decline: what an iPhone
    // gets. Android phones get the same call as data only (androidCallMessage below).
    if (isCall) {
      return {
        to,
        title: title || "Apnajoda",
        body: body || "",
        data: callData,
        sound: "default",
        priority: "high",
        channelId: "incoming_calls",
        categoryId: "incoming_call",
        ttl: 60,
      };
    }
    return {
      to,
      title: title || "Apnajoda",
      body: body || "",
      data: callData,
      // A chat set to Silent: no sound, on Android's quiet channel.
      sound: extra.silent ? null : "default",
      priority: "high",
      channelId: extra.silent ? "quiet" : "default",
      // A chat message: its buttons (Reply) come from this category on the phone.
      ...(extra.categoryId ? { categoryId: extra.categoryId } : {}),
    };
  });
}

/** The call ringtones the app ships (each one is also a notification channel on the phone). */
const CALL_RINGTONES = ["classic", "soft_bell", "marimba", "sitar", "bansuri", "piano", "digital", "chime", "romantic", "retro", "tabla", "calm"];

/** The notification channel a call rings on, for the ringtone a phone chose (the default call sound when none). */
function callChannelFor(ringtone) {
  return CALL_RINGTONES.includes(ringtone) ? `incoming_calls_${ringtone}` : "incoming_calls";
}

/**
 * A call to an Android phone goes as data only. With a title, Expo sends it as an FCM
 * notification, which Android shows by itself while the app is closed, without waking
 * the app's call service: the phone showed a silent notification and never rang. As
 * data, the call service (v11+) gets it every time, rings the phone's own ringtone and
 * shows the call with Accept and Decline.
 */
function androidCallMessage(message) {
  return { to: message.to, data: message.data, priority: "high", ttl: 60 };
}

/**
 * A call that ended (the caller hung up, or it was missed): data only, so the phone's
 * call service stops ringing even while the app is closed. iPhones get no such push.
 */
function callEndedMessages(rows, payload) {
  return rows
    .filter((row) => row.platform !== "ios")
    .map((row) => ({
      to: row.token,
      data: { type: "call_ended", callId: String(payload.callId) },
      priority: "high",
      ttl: 60,
    }));
}

/**
 * A chat message to an Android app that builds its own chat notification (v24+):
 * data only, so the app's messaging service gets it even while the app is closed
 * and shows it with a Reply box. With a title, Android would show it by itself,
 * without the box.
 */
function chatReplyMessage(message, userId) {
  const peerId = message.data.conversationId;
  // With these the phone sends the reply itself, so it goes out even with the app closed.
  const reply = userId && peerId
    ? { replyUrl: `${env.apiUrl}/chat/reply-from-push`, replyKey: makeReplyKey(userId, peerId, message.to) }
    : {};
  return {
    to: message.to,
    data: { ...message.data, title: message.title, message: message.body, channelId: message.channelId, ...reply },
    priority: "high",
  };
}

/** One message per phone. A call rings on the channel of that phone's own ringtone. */
function messagesFor(rows, payload, userId) {
  if (payload?.type === "call_ended") return callEndedMessages(rows, payload);
  if (payload?.categoryId === "chat_message") {
    return rows.flatMap((row) =>
      expoMessages([row.token], payload).map((message) =>
        row.platform === "android" && row.chat_reply ? chatReplyMessage(message, userId) : message,
      ),
    );
  }
  if (payload?.type !== "incoming_call") return expoMessages(rows.map((row) => row.token), payload);
  // The ringtone rides in the data, so the phone's call screen loops that one (the default when none).
  return rows.flatMap((row) =>
    expoMessages([row.token], { ...payload, ringtone: CALL_RINGTONES.includes(row.call_ringtone) ? row.call_ringtone : "soft_bell" }).map((message) =>
      row.platform === "ios" ? { ...message, channelId: callChannelFor(row.call_ringtone) } : androidCallMessage(message),
    ),
  );
}

async function notifyDevices(userId, payload) {
  const rows = await query("SELECT token, platform, call_ringtone, chat_reply FROM device_push_tokens WHERE user_id = ?", [userId]);
  if (!rows.length) return;
  const tokens = rows.map((row) => row.token);
  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(messagesFor(rows, payload, userId)),
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json().catch(() => ({}));
    const tickets = Array.isArray(result.data) ? result.data : [];
    // A phone that no longer has the app: forget its token.
    const gone = tickets
      .map((ticket, index) => (ticket?.details?.error === "DeviceNotRegistered" ? tokens[index] : null))
      .filter(Boolean);
    if (gone.length) {
      await query(`DELETE FROM device_push_tokens WHERE token IN (${gone.map(() => "?").join(", ")})`, gone);
    }
    console.log(`[PUSH APP] to user ${userId}: ${tickets.filter((t) => t?.status === "ok").length}/${tokens.length}`);
  } catch (error) {
    console.log(`[PUSH APP FAILED] to user ${userId}: ${error.message}`);
  }
}

async function notifyUser(userId, payload) {
  // The phone app first - it does not need the website's VAPID keys.
  await notifyDevices(userId, payload);
  if (!env.push.publicKey || !env.push.privateKey) {
    console.log("[PUSH SKIPPED] VAPID keys are not set in .env");
    return;
  }
  const subs = await query(
    "SELECT * FROM push_subscriptions WHERE user_id = ?",
    [userId],
  );
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload),
      );
      console.log(`[PUSH SENT] to user ${userId}`);
    } catch (error) {
      console.log(
        `[PUSH FAILED] to user ${userId}: ${error.statusCode || ""} ${error.body || error.message}`,
      );
      if (error.statusCode === 404 || error.statusCode === 410) {
        await query("DELETE FROM push_subscriptions WHERE id = ?", [sub.id]);
      }
    }
  }
}

/**
 * Tells the callee's phone that a call is over, so it stops ringing. Only the app's
 * own devices get it: a website push cannot stop a ringing phone.
 */
function notifyCallEnded(userId, callId) {
  return notifyDevices(userId, { type: "call_ended", callId });
}

module.exports = {
  saveSubscription,
  removeSubscription,
  notifyUser,
  notifyCallEnded,
  saveDeviceToken,
  callChannelFor,
  removeDeviceToken,
  isExpoToken,
  expoMessages,
  messagesFor,
};
