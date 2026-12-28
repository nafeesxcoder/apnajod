/** Answering a chat from its notification, with the app closed. */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../src/config/db");

const TOKEN = "ExponentPushToken[phone]";
let phones;
let account;
let existing;
let inserted;
db.query = async (sql, params = []) => {
  if (/FROM device_push_tokens/.test(sql)) return params[0] === "me" ? phones : [];
  if (/FROM users/.test(sql)) return [account];
  if (/SELECT sender_id FROM chat_messages/.test(sql)) return existing;
  if (/INSERT INTO chat_messages/.test(sql)) {
    inserted.push({ id: params[0], conversationId: params[1], senderId: params[2], payload: JSON.parse(params[4]) });
    return { affectedRows: 1 };
  }
  if (/SELECT \* FROM chat_messages WHERE id/.test(sql)) {
    const m = inserted.at(-1);
    return [{ id: m.id, conversation_id: m.conversationId, sender_id: m.senderId, message_type: "text", payload: JSON.stringify(m.payload), status: "sent", created_at_ms: 1 }];
  }
  return [];
};
const followService = require("../src/services/followService");
let allowed;
followService.canMessage = async () => ({ allowed });

const { makeReplyKey, readReplyKey, TTL_MS } = require("../src/services/chatReplyKey");
const { messagesFor } = require("../src/services/pushService");
const { replyFromPush } = require("../src/services/chatService");

const reply = (over = {}) => replyFromPush({ key: makeReplyKey("me", "riya", TOKEN), id: "reply-0001", text: " Haan ", ...over });

beforeEach(() => {
  phones = [{ token: TOKEN }];
  account = { status: "active", suspended_until: null, expired: 0 };
  existing = [];
  inserted = [];
  allowed = true;
});

test("the reply goes to that chat, from the phone's own member", async () => {
  assert.deepEqual(await reply(), { id: "reply-0001" });
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].senderId, "me");
  assert.equal(inserted[0].conversationId, "dm:me:riya");
  assert.equal(inserted[0].payload.text, "Haan");
});

test("trying again with the same id sends nothing more", async () => {
  existing = [{ sender_id: "me" }];
  assert.deepEqual(await reply(), { id: "reply-0001" });
  assert.equal(inserted.length, 0);
  existing = [{ sender_id: "riya" }];
  await assert.rejects(reply(), { status: 409 });
});

test("a key stops working after sign-out, or on another phone", async () => {
  phones = [];
  await assert.rejects(reply(), { status: 401 });
  phones = [{ token: "ExponentPushToken[other]" }];
  await assert.rejects(reply(), { status: 401 });
  assert.equal(inserted.length, 0);
});

test("a forged, changed, expired or missing key is refused", async () => {
  const key = makeReplyKey("me", "riya", TOKEN, 1000);
  assert.equal(readReplyKey(key, 2000).peerId, "riya");
  assert.equal(readReplyKey(key, 1000 + TTL_MS + 1), null);
  assert.equal(readReplyKey(key.replace(".riya.", ".aman."), 2000), null);
  assert.equal(readReplyKey(key.replace("me.", "you."), 2000), null);
  for (const bad of [undefined, "", "a.b.c.d.e", { a: 1 }]) await assert.rejects(reply({ key: bad }), { status: 401 });
  await assert.rejects(replyFromPush(undefined), { status: 401 });
});

test("suspended, blocked, empty or without a proper id: nothing is sent", async () => {
  await assert.rejects(reply({ text: "  " }), { status: 400 });
  await assert.rejects(reply({ id: "x" }), { status: 400 });
  allowed = false;
  await assert.rejects(reply(), { status: 403 });
  allowed = true;
  account = { status: "suspended", suspended_until: null, expired: 0 };
  await assert.rejects(reply(), { status: 403 });
  assert.equal(inserted.length, 0);
});

test("only a phone with the Reply box gets the key, and it is for that phone", () => {
  const rows = [
    { token: TOKEN, platform: "android", chat_reply: 1 },
    { token: "ExponentPushToken[old]", platform: "android", chat_reply: 0 },
  ];
  const [fresh, old] = messagesFor(rows, { title: "Riya", body: "Hi", conversationId: "riya", categoryId: "chat_message" }, "me");
  assert.match(fresh.data.replyUrl, /\/chat\/reply-from-push$/);
  assert.equal(readReplyKey(fresh.data.replyKey).userId, "me");
  assert.equal(old.data.replyKey, undefined);
});

test("the route is open without sign-in, and limited", () => {
  const routes = require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/routes/chatRoutes.js"), "utf8");
  const at = routes.indexOf("router.post('/reply-from-push', replyLimiter");
  assert.ok(at > 0 && at < routes.indexOf("router.use(requireAuth)"));
});
