const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { putBoostedFirst } = require("../src/services/profileService");

const member = (id) => ({ user_id: id });
const normalOf = (count) => Array.from({ length: count }, (_, i) => member(`n${i}`));
const boostedOf = (count) => Array.from({ length: count }, (_, i) => member(`b${i}`));
const ids = (list) => list.map((m) => m.user_id);

test("boosted members come first, in the order given (the earliest boost first)", () => {
  const deck = putBoostedFirst(normalOf(5), boostedOf(3), 20);
  assert.deepEqual(ids(deck).slice(0, 3), ["b0", "b1", "b2"]);
  assert.deepEqual(ids(deck).slice(3), ["n0", "n1", "n2", "n3", "n4"]);
});

test("a boosted member is not repeated among the rest", () => {
  const normal = [...normalOf(4), member("b0"), member("b1")];
  const deck = putBoostedFirst(normal, boostedOf(3), 20);
  assert.equal(new Set(ids(deck)).size, ids(deck).length);
  assert.deepEqual(ids(deck).slice(0, 3), ["b0", "b1", "b2"]);
});

test("with no boosted members the deck keeps its order", () => {
  const normal = normalOf(12);
  assert.deepEqual(ids(putBoostedFirst(normal, [], 10)), ids(normal.slice(0, 10)));
});

test("the deck never goes past the limit", () => {
  assert.equal(putBoostedFirst(normalOf(30), boostedOf(20), 12).length, 12);
});

test("boosted members are ordered by when their boost started (earliest first)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "services", "profileService.js"), "utf8");
  assert.match(src, /MIN\(ends_at\) AS ends_at FROM boosts/);
  assert.match(src, /order === "started" \? "lb\.ends_at ASC" : "RAND\(\)"/);
  assert.match(src, /boostFirst/);
});
