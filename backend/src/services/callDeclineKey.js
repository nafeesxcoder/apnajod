const crypto = require("crypto");
const env = require("../config/env");

/** How long a call's decline key works: a ring lasts a minute, this allows for a slow phone. */
const TTL_MS = 10 * 60 * 1000;

function mac(callId, calleeId, expiresAt) {
  return crypto
    .createHmac("sha256", env.jwt.accessSecret)
    .update(`call-decline:${callId}:${calleeId}:${expiresAt}`)
    .digest("hex");
}

/**
 * A key the phone can send, without signing in, to decline this one call from its
 * notification. It is only good for declining that call, for that callee, until it expires.
 */
function makeDeclineKey(callId, calleeId, now = Date.now()) {
  const expiresAt = now + TTL_MS;
  return `${callId}.${calleeId}.${expiresAt}.${mac(callId, calleeId, expiresAt)}`;
}

/** The call and callee the key is for, or null when it is forged, changed or expired. */
function readDeclineKey(key, now = Date.now()) {
  const parts = String(key || "").split(".");
  if (parts.length !== 4) return null;
  const [callId, calleeId, expiresAt, given] = parts;
  if (!callId || !calleeId || !/^\d+$/.test(expiresAt) || Number(expiresAt) < now) return null;
  const expected = Buffer.from(mac(callId, calleeId, expiresAt));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  return { callId, calleeId };
}

module.exports = { makeDeclineKey, readDeclineKey, TTL_MS };
