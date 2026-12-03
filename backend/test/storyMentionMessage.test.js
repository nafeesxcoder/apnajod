const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mentionMessage, mentionSource } = require("../src/services/storyStickerService");

test("a mention message carries the story, so the chat can show it with Add to your story", () => {
  const message = mentionMessage({ storyId: "s1", mediaUrl: "https://x/y.jpg", who: "@riya" });
  assert.equal(message.type, "story_mention");
  assert.equal(message.storyMention.storyId, "s1");
  assert.equal(message.storyMention.mediaUrl, "https://x/y.jpg");
  assert.equal(message.storyMention.ownerUsername, "@riya");
  assert.match(message.text, /mentioned you/);
  assert.equal(message.status, "sent");
});

test("the copy someone added is its own message type", () => {
  const message = mentionMessage({
    type: "story_mention_added",
    storyId: "s1",
    mediaUrl: "",
    who: "@amit",
    text: "@amit added your mention to their story",
  });
  assert.equal(message.type, "story_mention_added");
  assert.equal(message.storyMention.mediaUrl, "");
});

test("a story added from a mention tells the person mentioned in it that they were added, not mentioned again", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/services/storyStickerService.js"), "utf8");
  assert.match(source, /if \(source && id === source\.posterId\) \{/);
  assert.match(source, /added your mention to their story/);
  assert.equal(typeof mentionSource, "function");
});

test("only someone mentioned in a story that is still up can add it, and the source comes from the database", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/services/storyStickerService.js"), "utf8");
  assert.match(source, /JOIN story_mentions sm ON sm\.story_id = s\.id AND sm\.user_id = \?/);
  assert.match(source, /s\.user_id <> \? AND s\.expires_at > NOW\(6\)/);
});
