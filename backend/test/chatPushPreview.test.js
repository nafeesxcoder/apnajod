/**
 * A chat notification shows the words typed, never the stored reply code,
 * and carries the category that gives it a Reply box.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { chatPreviewText } = require("../src/utils/chatPreview");
const { expoMessages } = require("../src/services/pushService");

const chat = fs.readFileSync(path.join(__dirname, "..", "src/services/chatService.js"), "utf8");

test("a reply shows only its own text", () => {
  assert.equal(chatPreviewText("↩REPLY|1798-dv5p3|Maine kaha tha|Haan theek hai"), "Haan theek hai");
  assert.equal(chatPreviewText("↩REPLY|id|quote|a | b"), "a | b");
});

test("a game answer shows the answer, not the code", () => {
  assert.equal(chatPreviewText("🎮REPLY|id|Truth or Dare|Truth"), "🎮 Truth");
});

test("plain text and broken codes are left as they are", () => {
  assert.equal(chatPreviewText("Hello"), "Hello");
  assert.equal(chatPreviewText("↩REPLY|onlyid"), "↩REPLY|onlyid");
  assert.equal(chatPreviewText(undefined), "");
});

test("the chat notification uses the clean text and the chat_message category", () => {
  assert.match(chat, /const text = message\.text \? chatPreviewText\(message\.text\)/);
  assert.match(chat, /categoryId: "chat_message"/);
});

test("the category reaches the phone, on the message and in its data", () => {
  const [message] = expoMessages(["ExponentPushToken[a]"], { title: "R", body: "Hi", conversationId: "u1", categoryId: "chat_message" });
  assert.equal(message.categoryId, "chat_message");
  assert.equal(message.data.categoryId, "chat_message");
  const [plain] = expoMessages(["ExponentPushToken[a]"], { title: "R", body: "Hi" });
  assert.equal(plain.categoryId, undefined);
});
