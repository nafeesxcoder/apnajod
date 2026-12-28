const crypto = require("crypto");
const { query } = require("../config/db");
const pushService = require("./pushService");
const { chatPreviewText } = require("../utils/chatPreview");
const realtime = require("./realtime");
const followService = require("./followService");
const { readReplyKey, deviceMark } = require("./chatReplyKey");
const { currentSuspension } = require("./suspensionService");
const { suspendedMessage } = require("../utils/suspension");

/**
 * A direct conversation is addressed by the OTHER person's user id, which is
 * convenient for callers but cannot be what it is stored under: each side
 * would then write under a different id and neither would see the other's
 * messages after a reload. Storage uses a stable key built from both ids.
 */
function storageKey(a, b) {
  return `dm:${[a, b].sort().join(":")}`;
}

/** The id a given viewer addresses this conversation by. */
function addressFor(participants, viewerId) {
  return participants.find((pid) => pid !== viewerId) || viewerId;
}

/**
 * May `userId` open a conversation with `peerId`?
 *
 * The permission rule lives in followService.canMessage(), which now only
 * allows a mutual match (blocks still win). The error text is deliberately
 * generic — an attacker should not be able to tell "no match" from "blocked"
 * from "user does not exist" by reading it.
 */
async function assertParticipant(peerId, userId) {
  const permission = await followService.canMessage(userId, peerId);
  if (permission.allowed) return [userId, peerId];

  const err = new Error("This conversation is not available.");
  err.status = 403;
  throw err;
}

/**
 * Same as assertParticipant, but takes a storage conversation id
 * ("dm:<idA>:<idB>") instead of a peer id. Useful in code paths that
 * already have a conversation id (date proposals, etc.).
 */
async function assertParticipantByConversationId(conversationId, userId) {
  const parts = String(conversationId || "").split(":");
  if (parts.length !== 3 || parts[0] !== "dm") {
    const err = new Error("This conversation is not available.");
    err.status = 403;
    throw err;
  }
  const [, a, b] = parts;
  if (a !== userId && b !== userId) {
    const err = new Error("This conversation is not available.");
    err.status = 403;
    throw err;
  }
  const peerId = a === userId ? b : a;
  return assertParticipant(peerId, userId);
}

function parseJsonColumn(value, fallback) {
  if (value === null || value === undefined) return fallback;
  return typeof value === "string" ? JSON.parse(value) : value;
}

/**
 * What a message looks like to one person: a date card's "I'm safe" for
 * them, a poll's counts and their own vote. The raw lists of who did what
 * never leave the server.
 */
function viewerExtras(payload, viewerId) {
  const out = {};
  if (payload.date) {
    const safeBy = Array.isArray(payload.date.safeBy) ? payload.date.safeBy : [];
    const { safeBy: _hidden, ...date } = payload.date;
    out.date = { ...date, safeByMe: safeBy.includes(viewerId), safeCount: safeBy.length };
  }
  if (payload.poll && Array.isArray(payload.poll.options)) {
    const votes = payload.poll.votes && typeof payload.poll.votes === "object" ? payload.poll.votes : {};
    const counts = payload.poll.options.map((_, i) => Object.values(votes).filter((v) => Number(v) === i).length);
    const mine = Object.prototype.hasOwnProperty.call(votes, viewerId) ? Number(votes[viewerId]) : null;
    out.poll = { question: payload.poll.question, options: payload.poll.options, counts, myVote: mine };
  }
  return out;
}

function rowToMessage(row, viewerId) {
  const payload = parseJsonColumn(row.payload, {});
  const starredBy = parseJsonColumn(row.starred_by, []);
  const hiddenBy = parseJsonColumn(row.hidden_by, []);
  const reactionsMap = parseJsonColumn(row.reactions, {});
  return {
    ...payload,
    ...viewerExtras(payload, viewerId),
    id: row.id,
    senderId: row.sender_id,
    mine: row.sender_id === viewerId,
    status: row.status,
    createdAt: Number(row.created_at_ms),
    starredByMe: starredBy.includes(viewerId),
    hiddenForMe: hiddenBy.includes(viewerId),
    pinnedAt: row.pinned_at ? new Date(row.pinned_at).getTime() : undefined,
    reactions: (() => {
      const mine = reactionsMap[viewerId];
      const otherId = Object.keys(reactionsMap).find((id) => id !== viewerId);
      const partner = otherId ? reactionsMap[otherId] : undefined;
      if (!mine && !partner) return undefined;
      const result = {};
      if (mine) result.me = mine;
      if (partner) result.partner = partner;
      return result;
    })(),
    editedAt: row.edited_at
      ? new Date(row.edited_at).getTime()
      : payload.editedAt,
    deletedAt: row.deleted_at ? new Date(row.deleted_at).getTime() : undefined,
    deletedForEveryone: !!row.deleted_for_everyone,
  };
}

// Push a changed message (edit / delete / reaction) to both participants,
// each rendered from their own point of view (mine, reactions, stars).
async function emitMessageUpdate(peerId, row, actingUserId) {
  try {
    const participants = await assertParticipant(peerId, actingUserId);
    participants.forEach((pid) =>
      realtime.emitToUser(pid, "message:update", {
        conversationId: addressFor(participants, pid),
        message: rowToMessage(row, pid),
      }),
    );
  } catch {
    /* realtime is best-effort */
  }
}

/**
 * Load a message the caller is allowed to see. The first argument is the
 * peer id (the other person), matching every other public function in this
 * module.
 */
async function getOwnedMessage(peerId, userId, messageId) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const rows = await query(
    "SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  if (!rows.length) {
    const err = new Error("Message not found");
    err.status = 404;
    throw err;
  }
  return rows[0];
}

/** The app's limit for typed words, with room for the quoted line a reply carries. */
const MAX_TEXT = 4000 + 300;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

async function editMessage(peerId, userId, messageId, text) {
  if (!text.trim()) throw badRequest("A message cannot be empty.");
  if (text.length > MAX_TEXT) throw badRequest("This message is too long.");
  const conversationId = storageKey(userId, peerId);
  const row = await getOwnedMessage(peerId, userId, messageId);
  if (row.sender_id !== userId) {
    const err = new Error("You can only edit your own messages.");
    err.status = 403;
    throw err;
  }
  if (row.deleted_at) {
    const err = new Error("This message has been deleted.");
    err.status = 400;
    throw err;
  }
  if (row.message_type !== "text") throw badRequest("Only a text message can be edited.");
  const payload = parseJsonColumn(row.payload, {});
  payload.text = text;
  await query(
    "UPDATE chat_messages SET payload = ?, edited_at = NOW(6), updated_at_ms = ? WHERE id = ? AND conversation_id = ?",
    [JSON.stringify(payload), Date.now(), messageId, conversationId],
  );
  const [updated] = await query(
    "SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  emitMessageUpdate(peerId, updated, userId);
  return rowToMessage(updated, userId);
}

/** A coordinate from the phone, or null if it is not a real one. */
function validCoordinate(value, limit) {
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

/**
 * Live location: the sharer's phone keeps sending its spot while the share
 * lasts (30 minutes). Each update moves the card both people see. Only the
 * sharer can move it, and only while it is still live.
 */
async function updateLiveLocation(peerId, userId, messageId, location) {
  const conversationId = storageKey(userId, peerId);
  const latitude = validCoordinate(location?.latitude, 90);
  const longitude = validCoordinate(location?.longitude, 180);
  if (latitude === null || longitude === null) {
    const err = new Error("That location is not valid.");
    err.status = 400;
    throw err;
  }
  const row = await getOwnedMessage(peerId, userId, messageId);
  if (row.sender_id !== userId || row.message_type !== "location") {
    const err = new Error("Only the one who shared this location can move it.");
    err.status = 403;
    throw err;
  }
  const payload = parseJsonColumn(row.payload, {});
  const shared = payload.location;
  if (!shared?.live) {
    const err = new Error("This location is not live.");
    err.status = 400;
    throw err;
  }
  if (shared.expiresAt && Date.now() > Number(shared.expiresAt)) {
    const err = new Error("Live location has ended.");
    err.status = 410;
    throw err;
  }
  const accuracy = validCoordinate(location?.accuracy, 100000);
  const now = Date.now();
  payload.location = { ...shared, latitude, longitude, accuracy: accuracy ?? undefined, updatedAt: now };
  await query(
    "UPDATE chat_messages SET payload = ?, updated_at_ms = ? WHERE id = ? AND conversation_id = ?",
    [JSON.stringify(payload), now, messageId, conversationId],
  );
  const [updated] = await query(
    "SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  emitMessageUpdate(peerId, updated, userId);
  return rowToMessage(updated, userId);
}

/** The sharer stops: the card says so, and nothing more is sent. */
async function stopLiveLocation(peerId, userId, messageId) {
  const conversationId = storageKey(userId, peerId);
  const row = await getOwnedMessage(peerId, userId, messageId);
  if (row.sender_id !== userId || row.message_type !== "location") {
    const err = new Error("Only the one who shared this location can stop it.");
    err.status = 403;
    throw err;
  }
  const payload = parseJsonColumn(row.payload, {});
  if (payload.location) payload.location = { ...payload.location, live: false, expiresAt: Date.now() };
  const now = Date.now();
  await query(
    "UPDATE chat_messages SET payload = ?, updated_at_ms = ? WHERE id = ? AND conversation_id = ?",
    [JSON.stringify(payload), now, messageId, conversationId],
  );
  const [updated] = await query(
    "SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  emitMessageUpdate(peerId, updated, userId);
  return rowToMessage(updated, userId);
}

const CLEARED_PAYLOAD = {
  text: undefined,
  uri: undefined,
  snap: undefined,
  sticker: undefined,
  voice: undefined,
  document: undefined,
  location: undefined,
  date: undefined,
  linkPreview: undefined,
};

async function softDeleteMessages(conversationId, ids) {
  if (!ids.length) return;
  await query(
    `UPDATE chat_messages SET payload = ?, deleted_at = NOW(6), deleted_for_everyone = 1, updated_at_ms = ?
     WHERE conversation_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
    [JSON.stringify(CLEARED_PAYLOAD), Date.now(), conversationId, ...ids],
  );
}

async function deleteMessage(peerId, userId, messageId) {
  const conversationId = storageKey(userId, peerId);
  const row = await getOwnedMessage(peerId, userId, messageId);
  if (row.sender_id !== userId) {
    const err = new Error("You can only delete your own messages.");
    err.status = 403;
    throw err;
  }
  await softDeleteMessages(conversationId, [messageId]);
  const [updated] = await query(
    "SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  emitMessageUpdate(peerId, updated, userId);
  return rowToMessage(updated, userId);
}

/** True for a message this member has not hidden ("Delete for me", "Clear chat"). Takes the member's id. */
const NOT_HIDDEN = "NOT JSON_CONTAINS(COALESCE(hidden_by, JSON_ARRAY()), JSON_QUOTE(?))";

/**
 * "Clear chat": every message in this chat goes from your side only (the other
 * person keeps theirs). New messages after that show as usual.
 */
async function clearConversationForMe(peerId, userId) {
  await assertParticipant(peerId, userId);
  const conversationId = storageKey(userId, peerId);
  // One statement however long the chat is.
  const result = await query(
    `UPDATE chat_messages
        SET hidden_by = JSON_ARRAY_APPEND(COALESCE(hidden_by, JSON_ARRAY()), '$', ?), updated_at_ms = ?
      WHERE conversation_id = ? AND ${NOT_HIDDEN}`,
    [userId, Date.now(), conversationId, userId],
  );
  return { ok: true, cleared: Number(result?.affectedRows) || 0 };
}

async function setMessageState(peerId, userId, messageId, input) {
  if (input.reaction && (typeof input.reaction !== "string" || input.reaction.length > 32))
    throw badRequest("That reaction is not valid.");
  const conversationId = storageKey(userId, peerId);
  const row = await getOwnedMessage(peerId, userId, messageId);
  let starredBy = parseJsonColumn(row.starred_by, []);
  if (typeof input.starred === "boolean") {
    starredBy = input.starred
      ? [...new Set([...starredBy, userId])]
      : starredBy.filter((id) => id !== userId);
  }
  let hiddenBy = parseJsonColumn(row.hidden_by, []);
  if (typeof input.hidden === "boolean") {
    hiddenBy = input.hidden
      ? [...new Set([...hiddenBy, userId])]
      : hiddenBy.filter((id) => id !== userId);
  }
  let pinnedAt = row.pinned_at;
  if (typeof input.pinned === "boolean") {
    pinnedAt = input.pinned ? new Date() : null;
  }
  const reactionsMap = parseJsonColumn(row.reactions, {});
  if (input.reaction !== undefined) {
    if (input.reaction) reactionsMap[userId] = input.reaction;
    else delete reactionsMap[userId];
  }
  await query(
    "UPDATE chat_messages SET starred_by = ?, hidden_by = ?, pinned_at = ?, reactions = ?, updated_at_ms = ? WHERE id = ? AND conversation_id = ?",
    [
      JSON.stringify(starredBy),
      JSON.stringify(hiddenBy),
      pinnedAt,
      JSON.stringify(reactionsMap),
      Date.now(),
      messageId,
      conversationId,
    ],
  );
  emitMessageUpdate(
    peerId,
    {
      ...row,
      starred_by: JSON.stringify(starredBy),
      hidden_by: JSON.stringify(hiddenBy),
      pinned_at: pinnedAt,
      reactions: JSON.stringify(reactionsMap),
    },
    userId,
  );
  return { ok: true };
}

async function getRetentionMode(conversationId, userId) {
  const rows = await query(
    "SELECT settings FROM chat_conversation_settings WHERE conversation_id = ? AND user_id = ?",
    [conversationId, userId],
  );
  if (!rows.length) return "keep";
  const settings = parseJsonColumn(rows[0].settings, {});
  return settings.retentionMode || "keep";
}

const MAX_PAGE_SIZE = 100;

// Query options for a page of the thread: `limit` rows, newest first, at or
// before `before` (ms). Anything missing or malformed means "no page".
function pageOptions({ limit, before } = {}) {
  const size = Number(limit);
  const beforeMs = Number(before);
  return {
    limit:
      Number.isInteger(size) && size > 0 ? Math.min(size, MAX_PAGE_SIZE) : undefined,
    beforeMs: Number.isFinite(beforeMs) && beforeMs > 0 ? beforeMs : undefined,
  };
}

async function listMessages(peerId, userId, sinceMs, page = {}) {
  const conversationId = storageKey(userId, peerId);
  const participants = await assertParticipant(peerId, userId);
  const expired = await query(
    `SELECT id FROM chat_messages WHERE conversation_id = ? AND expires_at IS NOT NULL
     AND expires_at <= NOW(6) AND deleted_for_everyone = 0`,
    [conversationId],
  );
  await softDeleteMessages(
    conversationId,
    expired.map((row) => row.id),
  );
  const { limit, beforeMs } = pageOptions(page);
  let rows;
  if (sinceMs) {
    rows = await query(
      `SELECT * FROM chat_messages WHERE conversation_id = ? AND updated_at_ms > ?
       ORDER BY created_at_ms ASC`,
      [conversationId, sinceMs],
    );
  } else if (limit) {
    // "<=" keeps a message that shares the cut-off millisecond; the client
    // drops the repeat by id. LIMIT is written in as a number, not bound: a
    // bound LIMIT fails on prepared statements. `limit` is a checked integer.
    const newest = await query(
      `SELECT * FROM chat_messages WHERE conversation_id = ? AND created_at_ms <= ?
       ORDER BY created_at_ms DESC LIMIT ${limit}`,
      [conversationId, beforeMs ?? Number.MAX_SAFE_INTEGER],
    );
    rows = newest.reverse();
  } else {
    rows = await query(
      `SELECT * FROM chat_messages WHERE conversation_id = ?
       ORDER BY created_at_ms ASC`,
      [conversationId],
    );
  }
  const toMarkRead = rows.filter(
    (row) =>
      row.sender_id !== userId &&
      row.status !== "read" &&
      !row.deleted_for_everyone,
  );
  if (toMarkRead.length) {
    const readIds = toMarkRead.map((row) => row.id);
    await query(
      `UPDATE chat_messages SET status = 'read', updated_at_ms = ?
       WHERE conversation_id = ? AND id IN (${readIds.map(() => "?").join(",")})`,
      [Date.now(), conversationId, ...readIds],
    );
    toMarkRead.forEach((row) => {
      row.status = "read";
    });
    const senderIds = [...new Set(toMarkRead.map((row) => row.sender_id))];
    senderIds.forEach((sid) =>
      realtime.emitToUser(sid, "message:status", {
        conversationId: addressFor(participants, sid),
        ids: toMarkRead
          .filter((row) => row.sender_id === sid)
          .map((row) => row.id),
        status: "read",
      }),
    );
  }
  const messages = rows.map((row) => rowToMessage(row, userId));
  const seenNow = rows.filter(
    (row) =>
      row.delete_after_seen &&
      row.sender_id !== userId &&
      !row.deleted_for_everyone,
  );
  await softDeleteMessages(
    conversationId,
    seenNow.map((row) => row.id),
  );
  return messages;
}

async function markConversationRead(peerId, userId) {
  const conversationId = storageKey(userId, peerId);
  const participants = await assertParticipant(peerId, userId);
  const rows = await query(
    `SELECT id FROM chat_messages
     WHERE conversation_id = ? AND sender_id <> ? AND status <> 'read' AND deleted_for_everyone = 0`,
    [conversationId, userId],
  );
  const ids = rows.map((row) => row.id);
  if (ids.length) {
    await query(
      `UPDATE chat_messages SET status = 'read', updated_at_ms = ?
       WHERE conversation_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
      [Date.now(), conversationId, ...ids],
    );
    const partnerId = participants.find((pid) => pid !== userId);
    realtime.emitToUser(partnerId, "message:status", {
      conversationId: addressFor(participants, partnerId),
      ids,
      status: "read",
    });
  }
  return { ids };
}

async function sendMessage(peerId, userId, message, options = {}) {
  const conversationId = storageKey(userId, peerId);
  const participants = await assertParticipant(peerId, userId);
  const id = String(message.id || crypto.randomUUID());
  if (id.length > 64) throw badRequest("A valid message id is required.");
  if (typeof message.text === "string" && message.text.length > MAX_TEXT)
    throw badRequest("This message is too long.");
  // The time a message arrives is the server's, never the sender's phone clock:
  // a phone that is set wrong would otherwise file its messages under the wrong time.
  const createdAtMs = Date.now();
  const {
    id: _id,
    senderId: _senderId,
    mine: _mine,
    status: _status,
    createdAt: _createdAt,
    starredByMe: _starredByMe,
    pinnedAt: _pinnedAt,
    reactions: _reactions,
    editedAt: _editedAt,
    deletedAt: _deletedAt,
    deletedForEveryone: _deletedForEveryone,
    hiddenForMe: _hiddenForMe,
    // Only the sender's phone knows these: still uploading, waiting to be sent, not sent.
    uploading: _uploading,
    sendState: _sendState,
    ...payload
  } = message;
  // A reply to someone's story: only the label is kept, never the story itself.
  if (payload.storyReply) payload.storyReply = { reaction: !!payload.storyReply.reaction };
  const retentionMode = await getRetentionMode(conversationId, userId);
  let expiresAt = null;
  let deleteAfterSeen = 0;
  if (retentionMode === "24_hours") {
    expiresAt = new Date(createdAtMs + 24 * 60 * 60 * 1000);
  } else if (retentionMode === "7_days") {
    expiresAt = new Date(createdAtMs + 7 * 24 * 60 * 60 * 1000);
  } else if (retentionMode === "after_seen") {
    deleteAfterSeen = 1;
  }
  // A phone that heard no answer sends the same id again: that message is already here, so it
  // is answered with, and the other person is not told twice. Someone else's id is refused,
  // or either of the two could write over the other's message.
  let resent = false;
  try {
    await query(
      `INSERT INTO chat_messages (id, conversation_id, sender_id, message_type, payload, status, created_at_ms, updated_at_ms, expires_at, delete_after_seen)
     VALUES (?, ?, ?, ?, ?, 'sent', ?, ?, ?, ?)`,
      [
        id,
        conversationId,
        userId,
        message.type || "text",
        JSON.stringify(payload),
        createdAtMs,
        createdAtMs,
        expiresAt,
        deleteAfterSeen,
      ],
    );
  } catch (error) {
    if (error?.code !== "ER_DUP_ENTRY") throw error;
    resent = true;
  }
  const [row] = await query(
    `SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?`,
    [id, conversationId],
  );
  if (resent && String(row?.sender_id) !== String(userId)) throw replyError(409, "This message id is already used.");
  const stored = rowToMessage(row, userId);
  if (resent) return stored;
  const recipientId = participants.find((pid) => pid !== userId);
  if (recipientId) {
    realtime.emitToUser(recipientId, "message:new", {
      conversationId: addressFor(participants, recipientId),
      message: rowToMessage(row, recipientId),
    });
    // A call note (missed, declined) shows in the chat without a push: the
    // call itself already rang and was notified.
    if (!options.quiet) {
      notifyRecipient(conversationId, userId, recipientId, stored, options).catch(
        () => undefined,
      );
    }
  }
  return stored;
}

function replyError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * A reply typed in a chat notification: the key from the push says who writes to whom,
 * so the app does not have to be open or signed in. The key stops working once that
 * phone no longer gets this member's notifications (signed out, or another account).
 */
async function replyFromPush({ key, id, text } = {}) {
  const parsed = readReplyKey(key);
  const phones = parsed
    ? await query("SELECT token FROM device_push_tokens WHERE user_id = ?", [parsed.userId])
    : [];
  if (!phones.some((phone) => deviceMark(phone.token) === parsed.device))
    throw replyError(401, "This reply key is not valid.");
  const { userId, peerId } = parsed;
  const suspension = await currentSuspension(userId);
  if (suspension.suspended) throw replyError(403, suspendedMessage(suspension.until));
  const words = typeof text === "string" ? text.trim() : "";
  if (!words) throw replyError(400, "The reply is empty.");
  if (typeof id !== "string" || !/^[\w-]{8,64}$/.test(id)) throw replyError(400, "A valid message id is required.");
  // The phone tries again with the same id when it heard no answer: already sent is sent.
  const [sent] = await query(
    "SELECT sender_id FROM chat_messages WHERE id = ? AND conversation_id = ?",
    [id, storageKey(userId, peerId)],
  );
  if (sent) {
    if (String(sent.sender_id) !== userId) throw replyError(409, "This message id is already used.");
    return { id };
  }
  const stored = await sendMessage(peerId, userId, { id, type: "text", text: words });
  // The app, if it is running with this chat open, shows the reply too.
  realtime.emitToUser(userId, "message:update", { conversationId: peerId, message: stored });
  // Whoever answers a message has read it. Not waited for: the phone needs its answer quickly.
  markConversationRead(peerId, userId).catch(() => undefined);
  return { id };
}

/** This member's app has just connected: what was waiting for them is now delivered. */
async function markDelivered(userId) {
  const rows = await query(
    `SELECT id, conversation_id, sender_id FROM chat_messages
      WHERE ${MY_CHATS} AND sender_id <> ? AND status = 'sent' AND deleted_for_everyone = 0`,
    [userId, userId, userId],
  );
  const chats = new Map();
  for (const row of rows) {
    const chat = chats.get(row.conversation_id) ?? { senderId: row.sender_id, ids: [] };
    chat.ids.push(row.id);
    chats.set(row.conversation_id, chat);
  }
  for (const [conversationId, { senderId, ids }] of chats) {
    await query(
      `UPDATE chat_messages SET status = 'delivered', updated_at_ms = ?
        WHERE conversation_id = ? AND status = 'sent' AND id IN (${ids.map(() => "?").join(",")})`,
      [Date.now(), conversationId, ...ids],
    );
    realtime.emitToUser(senderId, "message:status", { conversationId: userId, ids, status: "delivered" });
  }
}

async function notifyRecipient(conversationId, senderId, recipientId, message, options = {}) {
  // The second tick is for a message that got there: now if their app is connected,
  // otherwise when it next connects (markDelivered).
  if (realtime.isOnline(recipientId)) {
    await query(
      `UPDATE chat_messages SET status = 'delivered', updated_at_ms = ?
       WHERE id = ? AND conversation_id = ? AND status = 'sent'`,
      [Date.now(), message.id, conversationId],
    );
    realtime.emitToUser(senderId, "message:status", {
      // By the other person's id, as every chat event: the app dropped it under the storage id.
      conversationId: recipientId,
      ids: [message.id],
      status: "delivered",
    });
  }
  // The caller sends its own notification (a Ludo invite opens the game).
  if (options.push === false) return;
  const settingsRows = await query(
    "SELECT settings FROM chat_conversation_settings WHERE conversation_id = ? AND user_id = ?",
    [conversationId, recipientId],
  );
  let silent = false;
  if (settingsRows.length) {
    const settings = parseJsonColumn(settingsRows[0].settings, {});
    // Muted: forever, or until the time chosen (1 hour, 8 hours, a week).
    // Once that time has passed, notifications come back on their own.
    if (settings.notificationMode === "muted") {
      const until = Number(settings.mutedUntil) || 0;
      if (!until || until > Date.now()) return;
    } else if (settings.mutedUntil && Number(settings.mutedUntil) > Date.now()) return;
    silent = settings.notificationSound === "Silent";
  }
  const [profile] = await query(
    "SELECT first_name FROM profiles WHERE user_id = ?",
    [senderId],
  );
  const senderName = profile?.first_name || "Someone";
  const text = message.text ? chatPreviewText(message.text) : "";
  const preview = !text
    ? message.type === "festival" && message.festival?.greeting
      ? `Sent you a wish: ${String(message.festival.greeting).slice(0, 100)}`
      : "Sent you a message"
    : message.storyReply
      ? (message.storyReply.reaction ? `Reacted ${text} to your story` : `Replied to your story: ${text}`).slice(0, 120)
      : text.slice(0, 120);
  await pushService.notifyUser(recipientId, {
    title: senderName,
    body: preview,
    conversationId: addressFor([senderId, recipientId], recipientId),
    // Android shows a Reply box on it, so a reply can be sent without opening the chat.
    categoryId: "chat_message",
    ...(silent ? { silent: true } : {}),
  });
}

async function createDateProposal(peerId, userId, date) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO date_proposals (id, conversation_id, proposer_id, status, venue, category, area, time_label)
     VALUES (?, ?, ?, 'proposed', ?, ?, ?, ?)`,
    [
      id,
      conversationId,
      userId,
      date?.venue || null,
      date?.category || null,
      date?.area || null,
      date?.time || null,
    ],
  );
  return { id, status: "proposed" };
}

async function updateDatePlanStatus(userId, proposalId, status) {
  if (!proposalId) {
    const err = new Error("proposalId is required");
    err.status = 400;
    throw err;
  }
  const rows = await query("SELECT * FROM date_proposals WHERE id = ?", [
    proposalId,
  ]);
  if (!rows.length) {
    const err = new Error("Date proposal not found");
    err.status = 404;
    throw err;
  }
  // rows[0].conversation_id is "dm:<idA>:<idB>", not a peer id — resolve it.
  await assertParticipantByConversationId(rows[0].conversation_id, userId);
  const proposal = rows[0];
  const mine = proposal.proposer_id === userId;
  // The other person accepts or declines; whoever proposed it can cancel.
  if ((status === "accepted" || status === "declined") && mine) {
    const err = new Error("Only the person you invited can answer this plan.");
    err.status = 403;
    throw err;
  }
  if (status === "cancelled" && !mine) {
    const err = new Error("Only the person who proposed it can cancel this plan.");
    err.status = 403;
    throw err;
  }
  if (!["proposed", "countered"].includes(proposal.status) && status !== "cancelled") {
    const err = new Error("This plan has already been answered.");
    err.status = 409;
    throw err;
  }
  await query("UPDATE date_proposals SET status = ? WHERE id = ?", [
    status,
    proposalId,
  ]);
  await syncDateCard(proposal.conversation_id, proposalId, userId, (date) => ({ ...date, planStatus: status }));
  return { id: proposalId, status };
}

/** Changes the date card in the chat to match the plan, and shows it to both. */
async function syncDateCard(conversationId, proposalId, actingUserId, change) {
  const rows = await query(
    `SELECT * FROM chat_messages WHERE conversation_id = ? AND message_type = 'date' AND payload LIKE ?`,
    [conversationId, `%${proposalId}%`],
  );
  for (const row of rows) {
    const payload = parseJsonColumn(row.payload, {});
    if (!payload.date || payload.date.proposalId !== proposalId) continue;
    payload.date = change(payload.date);
    await query("UPDATE chat_messages SET payload = ?, updated_at_ms = ? WHERE id = ? AND conversation_id = ?", [
      JSON.stringify(payload),
      Date.now(),
      row.id,
      conversationId,
    ]);
    const [, a, b] = String(conversationId).split(":");
    const peerId = a === actingUserId ? b : a;
    await emitMessageUpdate(peerId, { ...row, payload: JSON.stringify(payload) }, actingUserId);
  }
}

/**
 * "I'm safe" after an accepted date: marks the plan done and counts as a
 * safe check-in for you in Safety Center.
 */
async function dateCheckIn(userId, proposalId) {
  const [proposal] = await query("SELECT * FROM date_proposals WHERE id = ?", [String(proposalId || "")]);
  if (!proposal) {
    const err = new Error("Date proposal not found");
    err.status = 404;
    throw err;
  }
  await assertParticipantByConversationId(proposal.conversation_id, userId);
  if (!["accepted", "completed"].includes(proposal.status)) {
    const err = new Error("You can check in once the date is accepted.");
    err.status = 409;
    throw err;
  }
  await query("UPDATE date_proposals SET status = 'completed' WHERE id = ?", [proposal.id]);
  await syncDateCard(proposal.conversation_id, proposal.id, userId, (date) => {
    const safeBy = Array.isArray(date.safeBy) ? date.safeBy : [];
    return { ...date, planStatus: "completed", safeBy: safeBy.includes(userId) ? safeBy : [...safeBy, userId] };
  });
  return { id: proposal.id, status: "completed", safe: true };
}

/** Your safe check-ins, for the number in Safety Center. */
async function safeCheckInCount(userId) {
  const [row] = await query(
    `SELECT COUNT(*) AS n FROM chat_messages
      WHERE message_type = 'date' AND payload LIKE '%safeBy%'
        AND JSON_CONTAINS(JSON_EXTRACT(payload, '$.date.safeBy'), JSON_QUOTE(?))`,
    [userId],
  );
  return Number(row?.n || 0);
}

/** A vote on a poll in the chat: one each, can be changed, results for both. */
async function votePoll(peerId, userId, messageId, choice) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const [row] = await query("SELECT * FROM chat_messages WHERE id = ? AND conversation_id = ?", [String(messageId), conversationId]);
  if (!row) {
    const err = new Error("That poll is no longer here.");
    err.status = 404;
    throw err;
  }
  const payload = parseJsonColumn(row.payload, {});
  const options = payload.poll && Array.isArray(payload.poll.options) ? payload.poll.options : null;
  const index = Number(choice);
  if (!options || !Number.isInteger(index) || index < 0 || index >= options.length) {
    const err = new Error("Choose one of the poll's options.");
    err.status = 400;
    throw err;
  }
  payload.poll.votes = { ...(payload.poll.votes || {}), [userId]: index };
  await query("UPDATE chat_messages SET payload = ?, updated_at_ms = ? WHERE id = ? AND conversation_id = ?", [
    JSON.stringify(payload),
    Date.now(),
    row.id,
    conversationId,
  ]);
  const updated = { ...row, payload: JSON.stringify(payload) };
  await emitMessageUpdate(peerId, updated, userId);
  return rowToMessage(updated, userId);
}

async function shareLiveLocation(peerId, userId, location, clientActionId) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO live_locations (id, conversation_id, sharer_id, client_action_id, latitude, longitude, label, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE latitude = VALUES(latitude), longitude = VALUES(longitude)`,
    [
      id,
      conversationId,
      userId,
      clientActionId,
      location?.latitude ?? null,
      location?.longitude ?? null,
      location?.label || null,
      location?.expiresAt ? new Date(location.expiresAt) : null,
    ],
  );
  return { ok: true };
}

const ONLINE_WINDOW_MS = 45 * 1000;
const TYPING_WINDOW_MS = 6 * 1000;
const typingByKey = new Map();

function typingKey(conversationId, userId) {
  return `${conversationId}:${userId}`;
}

async function setTyping(peerId, userId, typing) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const key = typingKey(conversationId, userId);
  if (!typing) {
    typingByKey.delete(key);
    return { ok: true };
  }
  const settings = await getSettings(peerId, userId);
  if (settings && settings.shareTypingStatus === false) {
    typingByKey.delete(key);
    return { ok: true };
  }
  typingByKey.set(key, Date.now());
  return { ok: true };
}

function isTypingFresh(conversationId, userId) {
  const at = typingByKey.get(typingKey(conversationId, userId));
  return !!at && Date.now() - at < TYPING_WINDOW_MS;
}

async function getPartnerPresence(peerId, userId) {
  const conversationId = storageKey(userId, peerId);
  const participants = await assertParticipant(peerId, userId);
  const partnerId = participants.find((id) => id !== userId);
  if (!partnerId) return { online: false, lastActiveAt: null, typing: false };
  const [row] = await query("SELECT last_active_at, hide_activity FROM users WHERE id = ?", [
    partnerId,
  ]);
  // "Hide activity status": either of you hid it, neither sees the other's.
  const [me] = await query("SELECT hide_activity FROM users WHERE id = ?", [userId]);
  if (Number(row?.hide_activity) === 1 || Number(me?.hide_activity) === 1) {
    return { online: false, lastActiveAt: null, typing: isTypingFresh(conversationId, partnerId), hidden: true };
  }
  const lastActiveAt = row?.last_active_at
    ? new Date(row.last_active_at).toISOString()
    : null;
  const online =
    !!lastActiveAt &&
    Date.now() - new Date(lastActiveAt).getTime() < ONLINE_WINDOW_MS;
  const typing = isTypingFresh(conversationId, partnerId);
  return { online, lastActiveAt, typing };
}

/**
 * Who is online among these members, for the chat list's green dots. A member
 * who hid their status, or you hid yours, is never shown as online.
 */
async function onlineFor(userId, ids) {
  const wanted = [...new Set(ids.map(String))]
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 100);
  const out = Object.fromEntries(wanted.map((id) => [id, false]));
  if (!wanted.length) return out;
  const [me] = await query("SELECT hide_activity FROM users WHERE id = ?", [userId]);
  if (Number(me?.hide_activity) === 1) return out;
  const rows = await query(
    `SELECT id, last_active_at, hide_activity FROM users WHERE id IN (${wanted.map(() => "?").join(",")})`,
    wanted,
  );
  const now = Date.now();
  for (const row of rows) {
    if (Number(row.hide_activity) === 1 || !row.last_active_at) continue;
    out[row.id] = now - new Date(row.last_active_at).getTime() < ONLINE_WINDOW_MS;
  }
  return out;
}

/** The newest message in a chat (0 when there is none), by the server's clock. */
async function lastMessageAt(conversationId) {
  const [row] = await query(
    "SELECT MAX(created_at_ms) AS last_at FROM chat_messages WHERE conversation_id = ? AND deleted_for_everyone = 0",
    [conversationId],
  );
  return Number(row?.last_at) || 0;
}

/**
 * Your saved settings as the list sees them. An archive that a newer message has
 * already undone reads as not archived, so the next archive starts fresh.
 */
function effectiveSettings(settings, lastAt) {
  if (!settings || !settings.conversationArchived) return settings;
  if (listFlags(settings, lastAt).archived) return settings;
  const next = { ...settings, conversationArchived: false };
  delete next.archivedAt;
  return next;
}

async function getSettings(peerId, userId) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const rows = await query(
    "SELECT settings FROM chat_conversation_settings WHERE conversation_id = ? AND user_id = ?",
    [conversationId, userId],
  );
  if (!rows.length) return null;
  return effectiveSettings(parseJsonColumn(rows[0].settings, null), await lastMessageAt(conversationId));
}

/** The chat background: a short id from the app's list (letters, digits, dashes). Anything else is dropped. */
function cleanBackground(value) {
  return typeof value === 'string' && /^[a-z0-9-]{1,32}$/.test(value) ? value : undefined;
}

/**
 * The archive time is the server's clock, the same clock that stamps each message:
 * a chat comes back when a message is newer than it. Archiving stamps now; keeping
 * an archive keeps its first stamp; restoring clears it. Any time the app sends is ignored.
 */
function stampArchive(previous, next, now = Date.now()) {
  const out = { ...(next || {}) };
  delete out.archivedAt;
  if (!out.conversationArchived) return out;
  const kept = previous && previous.conversationArchived && Number(previous.archivedAt) > 0;
  out.archivedAt = kept ? Number(previous.archivedAt) : now;
  return out;
}

async function saveSettings(peerId, userId, settings) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  if (settings && typeof settings === 'object') {
    settings = { ...settings, background: cleanBackground(settings.background) };
    if (settings.background === undefined) delete settings.background;
    const [previous] = await query(
      "SELECT settings FROM chat_conversation_settings WHERE conversation_id = ? AND user_id = ?",
      [conversationId, userId],
    );
    const lastAt = await lastMessageAt(conversationId);
    const before = previous ? effectiveSettings(parseJsonColumn(previous.settings, {}), lastAt) : {};
    settings = stampArchive(before, settings);
  }
  await query(
    `INSERT INTO chat_conversation_settings (conversation_id, user_id, settings)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE settings = VALUES(settings)`,
    [conversationId, userId, JSON.stringify(settings)],
  );
  // The saved settings come back, with the archive time the server stamped.
  return { ok: true, settings };
}

/** Screenshot notices already sent: one per chat every 30 seconds. */
const screenshotSent = new Map();

/**
 * You took a screenshot of this chat (the phone app can tell). The other
 * person sees "📸 Took a screenshot of this chat" from you - unless they
 * turned Screenshot alerts off in their settings for this chat.
 */
async function screenshotNotice(peerId, userId) {
  const conversationId = storageKey(userId, peerId);
  await assertParticipant(peerId, userId);
  const last = screenshotSent.get(`${conversationId}:${userId}`) || 0;
  if (Date.now() - last < 30 * 1000) return { sent: false, reason: "recent" };
  const [row] = await query(
    "SELECT settings FROM chat_conversation_settings WHERE conversation_id = ? AND user_id = ?",
    [conversationId, peerId],
  );
  const theirs = row ? parseJsonColumn(row.settings, {}) : {};
  if (theirs.screenshotAlerts === false) return { sent: false, reason: "off" };
  if (screenshotSent.size > 20000) screenshotSent.clear();
  screenshotSent.set(`${conversationId}:${userId}`, Date.now());
  const stored = await sendMessage(peerId, userId, {
    id: crypto.randomUUID(),
    type: "text",
    text: "📸 Took a screenshot of this chat",
    screenshotNotice: true,
    createdAt: Date.now(),
  });
  // sendMessage only tells the other person, so the one who took it gets the line here too.
  realtime.emitToUser(userId, "message:new", { conversationId: peerId, message: stored });
  return { sent: true };
}

/**
 * How a chat sits in your list: pinned to the top, archived (until a new
 * message arrives after you archived it), muted.
 */
function listFlags(settings, lastAt) {
  const s = settings || {};
  const archivedAt = Number(s.archivedAt) || 0;
  const muted =
    s.notificationMode === "muted"
      ? !Number(s.mutedUntil) || Number(s.mutedUntil) > Date.now()
      : false;
  return {
    pinned: !!s.conversationPinned,
    archived: !!s.conversationArchived && (!archivedAt || lastAt <= archivedAt),
    muted,
  };
}

/**
 * The chats this member is in ("dm:<a>:<b>"). Takes the member's id twice. The second half
 * uses the index on participant_b (migration 091), which holds this same expression (MySQL only
 * matches it with _utf8mb4 written out); without
 * the index it still works, only slower.
 */
const MY_CHATS =
  "(conversation_id LIKE CONCAT('dm:', ?, ':%') OR SUBSTRING_INDEX(conversation_id, _utf8mb4':', -1) = ?)";

async function listConversations(userId, limit = 100) {
  const rows = await query(
    `SELECT m.conversation_id,
            MAX(m.created_at_ms) AS last_at,
            SUM(CASE WHEN m.sender_id <> ? AND m.status <> 'read' AND ${NOT_HIDDEN} THEN 1 ELSE 0 END) AS unread
       FROM chat_messages m
      WHERE m.deleted_for_everyone = 0
        AND ${MY_CHATS}
      GROUP BY m.conversation_id
      ORDER BY last_at DESC
      LIMIT ${Number(limit)}`,
    [userId, userId, userId, userId],
  );
  if (!rows.length) return [];

  // 🔥 for every chat in one go. Lazy-required: streakService needs the
  // db module only, but keeping it out of the top keeps load order simple.
  const { forMember } = require("./streakService");
  // Your own settings for each chat: pinned, archived, muted.
  const others = new Map();
  for (const row of rows) {
    const [, a, b] = String(row.conversation_id).split(":");
    const otherId = a === userId ? b : a;
    if (otherId) others.set(row.conversation_id, otherId);
  }
  const otherIds = [...new Set(others.values())];
  if (!otherIds.length) return [];
  // All of these together, not one chat after another: the list opens as fast with many chats.
  const [streaks, settingRows, people, lastRows] = await Promise.all([
    forMember(userId),
    query("SELECT conversation_id, settings FROM chat_conversation_settings WHERE user_id = ?", [userId]),
    query(
      // The first profile photo, so the chat list and header show a face
      // (most members never set users.avatar_url).
      `SELECT u.id, u.username, u.full_name,
              COALESCE((SELECT ph.photo_url FROM profile_photos ph WHERE ph.user_id = u.id ORDER BY ph.position ASC LIMIT 1), u.avatar_url) AS avatar_url,
              u.is_private
         FROM users u WHERE u.id IN (${otherIds.map(() => "?").join(",")}) AND u.deleted_at IS NULL`,
      otherIds,
    ),
    // The newest message this member still sees: one they deleted for themselves is not shown here.
    Promise.all(
      [...others.keys()].map((conversationId) =>
        query(
          `SELECT * FROM chat_messages
            WHERE conversation_id = ? AND deleted_for_everyone = 0 AND ${NOT_HIDDEN}
            ORDER BY created_at_ms DESC LIMIT 1`,
          [conversationId, userId],
        ).then(([last]) => [conversationId, last]),
      ),
    ),
  ]);
  const personFor = new Map(people.map((person) => [person.id, person]));
  const lastFor = new Map(lastRows);
  const settingsFor = new Map(settingRows.map((s) => [s.conversation_id, parseJsonColumn(s.settings, {})]));

  const out = [];
  for (const row of rows) {
    const otherId = others.get(row.conversation_id);
    const person = personFor.get(otherId);
    if (!person) continue;
    const last = lastFor.get(row.conversation_id);

    out.push({
      conversationId: otherId,
      user: {
        userId: person.id,
        username: person.username,
        name: person.full_name || person.username,
        avatarUrl: person.avatar_url,
        isPrivate: !!person.is_private,
      },
      lastMessage: last ? rowToMessage(last, userId) : null,
      lastAt: Number(row.last_at) || 0,
      unread: Number(row.unread) || 0,
      streak: streaks.get(row.conversation_id) ?? { count: 0, atRisk: false, show: false },
      ...listFlags(settingsFor.get(row.conversation_id), Number(row.last_at) || 0),
    });
  }
  return out;
}

module.exports = {
  MY_CHATS,
  markDelivered,
  cleanBackground,
  storageKey,
  listConversations,
  listFlags,
  stampArchive,
  effectiveSettings,
  screenshotNotice,
  assertParticipant,
  assertParticipantByConversationId,
  dateCheckIn,
  safeCheckInCount,
  votePoll,
  listMessages,
  pageOptions,
  sendMessage,
  replyFromPush,
  clearConversationForMe,
  createDateProposal,
  updateDatePlanStatus,
  shareLiveLocation,
  updateLiveLocation,
  stopLiveLocation,
  getPartnerPresence,
  onlineFor,
  setTyping,
  isTypingFresh,
  markConversationRead,
  editMessage,
  deleteMessage,
  setMessageState,
  getSettings,
  saveSettings,
};
