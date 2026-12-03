const test = require("node:test");
const assert = require("node:assert/strict");
const { mentionMessage } = require("../src/services/storyStickerService");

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
