const assert = require("node:assert/strict");
const { test, before, beforeEach, after } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET ||= "test-access-secret-value";
process.env.JWT_REFRESH_SECRET ||= "test-refresh-secret-value";
process.env.DB_NAME = process.env.TEST_DB_NAME || "milaan_test";

const mysql = require("mysql2/promise");
const env = require("../src/config/env");

let available = false;
let skipReason = "";
let chatService;
let query;

before(async () => {
  const { host, port, user, password, database } = env.db;
  let admin;
  try {
    admin = await mysql.createConnection({ host, port, user, password });
  } catch (error) {
    skipReason =
      error.code === "ECONNREFUSED"
        ? `no MySQL on ${host}:${port}`
        : `cannot connect as ${user}: ${error.code || error.message}`;
    return;
  }
  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } catch (error) {
    skipReason = `cannot create ${database}: ${error.code || error.message}`;
    await admin.end();
    return;
  }
  await admin.end();

  const dir = path.join(__dirname, "..", "src", "migrations");
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
  });
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = fs
      .readFileSync(path.join(dir, file), "utf8")
      .replace(/^﻿/, "")
      .replace(/^\s*--.*$/gm, "")
      .replace(/\s--.*$/gm, "");
    for (const statement of sql
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean)) {
      try {
        await conn.query(statement);
      } catch (error) {
        if (
          ![
            "ER_DUP_FIELDNAME",
            "ER_DUP_KEYNAME",
            "ER_TABLE_EXISTS_ERROR",
          ].includes(error.code)
        ) {
          skipReason = `migration ${file} failed: ${error.code}`;
          break;
        }
      }
    }
    if (skipReason) break;
  }
  await conn.end();
  if (skipReason) return;

  ({ query } = require("../src/config/db"));
  chatService = require("../src/services/chatService");
  available = true;
});

after(async () => {
  if (!available) return;
  const { pool } = require("../src/config/db");
  await pool.end();
});

beforeEach(async () => {
  if (!available) return;
  await query("SET FOREIGN_KEY_CHECKS = 0");
  for (const t of [
    "chat_messages",
    "follows",
    "blocks",
    "mutual_matches",
    "users",
  ]) {
    await query(`TRUNCATE TABLE ${t}`);
  }
  await query("SET FOREIGN_KEY_CHECKS = 1");
});

async function member(username, { isPrivate = false } = {}) {
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO users (id, username, full_name, is_private, phone_verified_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [id, username, username, isPrivate ? 1 : 0],
  );
  return id;
}

async function match(a, b) {
  await query(
    `INSERT INTO mutual_matches (id, user_a_id, user_b_id) VALUES (?, ?, ?)`,
    [crypto.randomUUID(), a, b],
  );
}

const say = (from, to, text) =>
  chatService.sendMessage(to, from, {
    id: crypto.randomUUID(),
    type: "text",
    text,
    createdAt: Date.now(),
  });

const t = (name, fn) =>
  test(name, async (ctx) => {
    if (!available) return ctx.skip(skipReason || "database unavailable");
    return fn();
  });

t("a mutual match lets both people message each other", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await match(a, b);

  await say(a, b, "hello");
  const thread = await chatService.listMessages(b, a);
  assert.equal(thread.length, 1);
  assert.equal(thread[0].text, "hello");
});

t("a page of the thread is the newest messages, and the next page reaches further back", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await match(a, b);
  for (const text of ["one", "two", "three", "four", "five"]) {
    await say(a, b, text);
    // Keep the timestamps apart so the newest-first order is not a tie.
    await new Promise((resolve) => setTimeout(resolve, 3));
  }

  const newest = await chatService.listMessages(b, a, undefined, { limit: 2 });
  assert.deepEqual(newest.map((m) => m.text), ["four", "five"]);

  const older = await chatService.listMessages(b, a, undefined, {
    limit: 2,
    before: newest[0].createdAt,
  });
  assert.deepEqual(older.map((m) => m.text), ["three", "four"]);

  assert.equal((await chatService.listMessages(b, a)).length, 5);
});

t("a private account refuses a message without a match, and no error text leaks why", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await query("UPDATE users SET is_private = 1 WHERE id = ?", [b]);
  await assert.rejects(() => say(a, b, "hello"), /not available/i);
});

t("a public account takes a message from anyone, without a match", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await say(a, b, "hello");
});

t("a block stops the conversation even when a match exists", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await match(a, b);
  await say(a, b, "hello");

  await query(
    "INSERT INTO blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)",
    [crypto.randomUUID(), b, a],
  );

  await assert.rejects(() => say(a, b, "again"), /not available/i);
  await assert.rejects(() => chatService.listMessages(b, a), /not available/i);
});

t(
  "both people see the same thread, which is the point of the pair key",
  async () => {
    const a = await member("asha");
    const b = await member("bina");
    await match(a, b);

    await say(a, b, "hi from asha");
    await say(b, a, "hi back from bina");

    const seenByA = await chatService.listMessages(b, a);
    const seenByB = await chatService.listMessages(a, b);

    assert.equal(seenByA.length, 2, "asha should see both messages");
    assert.equal(seenByB.length, 2, "bina should see both messages");
    assert.deepEqual(
      seenByA.map((m) => m.text),
      ["hi from asha", "hi back from bina"],
    );
  },
);

t("a conversation is stored under one row group, not two", async () => {
  const a = await member("asha");
  const b = await member("bina");
  await match(a, b);

  await say(a, b, "one");
  await say(b, a, "two");
  const rows = await query(
    "SELECT DISTINCT conversation_id FROM chat_messages",
  );
  assert.equal(rows.length, 1, "both directions belong to one conversation");
  assert.match(rows[0].conversation_id, /^dm:/);
});

t("two different pairs do not share a conversation", async () => {
  const a = await member("asha");
  const b = await member("bina");
  const c = await member("chetan");
  await match(a, b);
  await match(a, c);

  await say(a, b, "to bina");
  await say(a, c, "to chetan");
  assert.equal((await chatService.listMessages(b, a)).length, 1);
  assert.equal((await chatService.listMessages(c, a)).length, 1);
});

t("the conversation list shows each person once, newest first", async () => {
  const me = await member("me");
  const first = await member("first_person");
  const second = await member("second_person");
  await match(me, first);
  await match(me, second);

  await say(me, first, "older");
  await new Promise((r) => setTimeout(r, 5));
  await say(second, me, "newer");

  const list = await chatService.listConversations(me);
  assert.equal(list.length, 2);
  assert.equal(
    list[0].user.username,
    "second_person",
    "newest conversation first",
  );
  assert.equal(list[1].user.username, "first_person");
  assert.equal(list[0].lastMessage.text, "newer");
});

t("the conversation list counts what you have not read", async () => {
  const me = await member("me");
  const them = await member("them");
  await match(me, them);

  await say(them, me, "one");
  await say(them, me, "two");

  let list = await chatService.listConversations(me);
  assert.equal(list[0].unread, 2);

  await chatService.listMessages(them, me);
  list = await chatService.listConversations(me);
  assert.equal(list[0].unread, 0);
});

t("your own messages are never counted as unread", async () => {
  const me = await member("me");
  const them = await member("them");
  await match(me, them);

  await say(me, them, "hello");
  const list = await chatService.listConversations(me);
  assert.equal(list[0].unread, 0);
});

t("an empty inbox is an empty list, not an error", async () => {
  const me = await member("me");
  assert.deepEqual(await chatService.listConversations(me), []);
});

t("resending a message answers with the first one and tells nobody again", async () => {
  const a = await member("resend_a");
  const b = await member("resend_b");
  await match(a, b);
  const realtime = require("../src/services/realtime");
  const real = realtime.emitToUser;
  const events = [];
  realtime.emitToUser = (to, event, body) => events.push({ to, event, body });
  try {
    const id = crypto.randomUUID();
    const first = await chatService.sendMessage(b, a, { id, type: "text", text: "hello", sendState: "sending" });
    assert.equal(first.sendState, undefined);
    const told = events.filter((e) => e.event === "message:new").length;
    const again = await chatService.sendMessage(b, a, { id, type: "text", text: "changed" });
    assert.equal(again.text, "hello");
    assert.equal(again.createdAt, first.createdAt);
    assert.equal(events.filter((e) => e.event === "message:new").length, told);
    // The other person cannot write over it by using its id.
    await assert.rejects(chatService.sendMessage(a, b, { id, type: "text", text: "mine now" }), { status: 409 });
    const [stored] = await chatService.listMessages(a, b);
    assert.equal(stored.text, "hello");
  } finally {
    realtime.emitToUser = real;
  }
});

t("the chat list shows and counts only what this member still sees", async () => {
  const a = await member("list_a");
  const b = await member("list_b");
  await match(a, b);
  await say(b, a, "first");
  const second = await say(b, a, "second");
  await chatService.setMessageState(b, a, second.id, { hidden: true });
  let [chat] = await chatService.listConversations(a);
  assert.equal(chat.lastMessage.text, "first");
  assert.equal(chat.unread, 1);
  assert.equal((await chatService.clearConversationForMe(b, a)).cleared, 1);
  assert.equal((await chatService.clearConversationForMe(b, a)).cleared, 0);
  assert.ok((await chatService.listMessages(b, a)).every((m) => m.hiddenForMe));
  assert.equal((await chatService.listMessages(a, b)).length, 2);
  [chat] = await chatService.listConversations(a);
  if (chat) assert.equal(chat.unread, 0);
});

t("too long, or not text: refused", async () => {
  const a = await member("limit_a");
  const b = await member("limit_b");
  await match(a, b);
  await assert.rejects(say(a, b, "x".repeat(5000)), { status: 400 });
  const sent = await say(a, b, "ok");
  await assert.rejects(chatService.editMessage(b, a, sent.id, "x".repeat(5000)), { status: 400 });
  await assert.rejects(chatService.setMessageState(b, a, sent.id, { reaction: "x".repeat(50) }), { status: 400 });
});

t("the second tick waits until the other person's app is connected", async () => {
  const a = await member("tick_a");
  const b = await member("tick_b");
  await match(a, b);
  const realtime = require("../src/services/realtime");
  const { emitToUser, isOnline } = realtime;
  const events = [];
  let online = false;
  realtime.emitToUser = (to, event, body) => events.push({ to, event, body });
  realtime.isOnline = () => online;
  const statusOf = async (id) =>
    (await query("SELECT status FROM chat_messages WHERE id = ?", [id]))[0].status;
  const settled = () => new Promise((done) => setTimeout(done, 150));
  try {
    const waiting = await say(a, b, "are you there");
    await settled();
    assert.equal(await statusOf(waiting.id), "sent");
    await chatService.markDelivered(a);
    assert.equal(await statusOf(waiting.id), "sent", "the sender connecting delivers nothing");
    await chatService.markDelivered(b);
    assert.equal(await statusOf(waiting.id), "delivered");
    assert.deepEqual(events.at(-1), {
      to: a,
      event: "message:status",
      body: { conversationId: b, ids: [waiting.id], status: "delivered" },
    });
    online = true;
    const now = await say(a, b, "hello");
    await settled();
    assert.equal(await statusOf(now.id), "delivered");
  } finally {
    Object.assign(realtime, { emitToUser, isOnline });
  }
});
