const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanStickers } = require("../src/services/storyStickerService");

const mention = (extra = {}) => ({ id: "m1", kind: "mention", userId: "u1", username: "riya", x: 0.5, y: 0.7, scale: 1, rotation: 0, ...extra });

test("an @mention keeps the gradient it was tapped to", () => {
  const [sticker] = cleanStickers([mention({ tone: 3 })]);
  assert.equal(sticker.tone, 3);
});

test("a mention with no gradient, or a gradient that does not exist, gets the first one", () => {
  assert.equal(cleanStickers([mention()])[0].tone, 0);
  assert.equal(cleanStickers([mention({ tone: 9 })])[0].tone, 0);
  assert.equal(cleanStickers([mention({ tone: -1 })])[0].tone, 0);
  assert.equal(cleanStickers([mention({ tone: "2" })])[0].tone, 0);
});
