const test = require("node:test");
const assert = require("node:assert/strict");
const { mixInBoosted, DECK_BOOST_CAP } = require("../src/services/profileService");

const member = (id) => ({ user_id: id });
const normalOf = (count) => Array.from({ length: count }, (_, i) => member(`n${i}`));
const boostedOf = (count) => Array.from({ length: count }, (_, i) => member(`b${i}`));
const isBoosted = (m) => m.user_id.startsWith("b");

test("boosted members never take the whole deck: at most the cap", () => {
  const deck = mixInBoosted(normalOf(30), boostedOf(20), 20);
  assert.equal(deck.length, 20);
  assert.equal(deck.filter(isBoosted).length, DECK_BOOST_CAP);
  assert.equal(deck.filter((m) => !isBoosted(m)).length, 20 - DECK_BOOST_CAP);
});

test("boosted members are spread out, never two in a row", () => {
  const deck = mixInBoosted(normalOf(40), boostedOf(20), 30);
  const positions = deck.map((m, i) => (isBoosted(m) ? i : -1)).filter((i) => i >= 0);
  for (let i = 1; i < positions.length; i += 1) {
    assert.ok(positions[i] - positions[i - 1] > 1, "two boosted members side by side");
  }
});

test("a boosted member never appears twice in the deck", () => {
  const normal = [...normalOf(10), member("b0"), member("b1")];
  const deck = mixInBoosted(normal, boostedOf(3), 20);
  const ids = deck.map((m) => m.user_id);
  assert.equal(new Set(ids).size, ids.length);
});

test("with no boosted members the deck keeps its order", () => {
  const normal = normalOf(12);
  const deck = mixInBoosted(normal, [], 10);
  assert.deepEqual(deck.map((m) => m.user_id), normal.slice(0, 10).map((m) => m.user_id));
});

test("a short deck still fills up with what there is", () => {
  const deck = mixInBoosted(normalOf(2), boostedOf(1), 10);
  assert.equal(deck.length, 3);
});
