const test = require("node:test");
const assert = require("node:assert/strict");
const { appendMention, MAX_MENTIONS, MAX_STICKERS } = require("../src/services/storyStickerService");

const mention = (userId) => ({ id: `m-${userId}`, kind: "mention", x: 0.5, y: 0.7, scale: 1, rotation: 0, userId, username: userId });
const poll = { id: "p1", kind: "poll", x: 0.5, y: 0.2, scale: 1, rotation: 0, question: "Q", options: ["a", "b"] };
const musicOf = (count) =>
  Array.from({ length: count }, (_, i) => ({ id: `s${i}`, kind: "music", x: 0.5, y: 0.5, scale: 1, rotation: 0, style: "card" }));

test("a new mention is added after the stickers already on the story", () => {
  const result = appendMention([poll], mention("u1"));
  assert.equal(result.added, true);
  assert.equal(result.stickers.length, 2);
  assert.equal(result.stickers[0].kind, "poll");
  assert.equal(result.stickers[1].userId, "u1");
});

test("someone already mentioned is not added twice", () => {
  const first = appendMention([poll], mention("u1")).stickers;
  const again = appendMention(first, mention("u1"));
  assert.equal(again.added, false);
  assert.equal(again.stickers.length, first.length);
});

test("at most five people are mentioned on one story", () => {
  const full = Array.from({ length: MAX_MENTIONS }, (_, i) => mention(`u${i}`));
  assert.throws(() => appendMention(full, mention("extra")), (error) => error.status === 400);
});

test("a story with no room for another sticker takes no mention", () => {
  const crowded = musicOf(MAX_STICKERS);
  assert.throws(() => appendMention(crowded, mention("u1")), (error) => error.status === 400);
});

test("the list it was given is not changed", () => {
  const before = [poll];
  appendMention(before, mention("u1"));
  assert.equal(before.length, 1);
});
