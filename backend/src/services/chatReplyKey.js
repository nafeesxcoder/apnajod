const crypto = require("crypto");
const env = require("../config/env");

/** How long a chat notification can be answered from its Reply box. */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Which phone the key was sent to: its push token, shortened so the token itself is not in the key. */
function deviceMark(pushToken) {
  return crypto.createHash("sha256").update(String(pushToken)).digest("hex").slice(0, 32);
}

function mac(userId, peerId, device, expiresAt) {
  return crypto
    .createHmac("sha256", env.jwt.accessSecret)
    .update(`chat-reply:${userId}:${peerId}:${device}:${expiresAt}`)
    .digest("hex");
}

/**
 * A key the phone can send, without signing in, to answer one person's message from its
 * notification. It is only good for a text from this member to that person, from the
 * phone it was sent to, until it expires.
 */
function makeReplyKey(userId, peerId, pushToken, now = Date.now()) {
  const expiresAt = now + TTL_MS;
  const device = deviceMark(pushToken);
  return `${userId}.${peerId}.${device}.${expiresAt}.${mac(userId, peerId, device, expiresAt)}`;
}

/** Who may write to whom, and from which phone, or null when the key is forged, changed or expired. */
function readReplyKey(key, now = Date.now()) {
  const parts = (typeof key === "string" ? key : "").split(".");
  if (parts.length !== 5) return null;
  const [userId, peerId, device, expiresAt, given] = parts;
  if (!userId || !peerId || !/^\d+$/.test(expiresAt) || Number(expiresAt) < now) return null;
  const expected = Buffer.from(mac(userId, peerId, device, expiresAt));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  return { userId, peerId, device };
}

module.exports = { makeReplyKey, readReplyKey, deviceMark, TTL_MS };
