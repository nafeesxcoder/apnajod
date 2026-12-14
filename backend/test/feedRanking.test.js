/**
 * How the Home feed is ranked for one viewer: fresh posts first, what is liked and
 * talked about, people you match with, and posts you have already been shown lower,
 * so a refresh brings something new to the top.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { CURSOR, feedScore, rankFeed, parseFeedCursor } = require("../src/utils/feedRanking");

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const post = (id, userId, hoursAgo) => ({ id, user_id: userId, created_at: new Date(NOW - hoursAgo * HOUR) });
const signals = (over = {}) => ({
  viewerId: "me",
  likes: new Map(),
  comments: new Map(),
  affinity: new Map(),
  matched: new Set(),
  seen: new Map(),
  dailyAuthors: new Set(),
  ...over,
});
const order = (rows, sig = signals()) => rankFeed(rows, sig, NOW).map((row) => row.id);

test("a fresh post comes before an old one", () => {
  assert.deepEqual(order([post("old", "a", 30), post("new", "b", 1)]), ["new", "old"]);
});

test("a post already shown lately drops below one that has not been shown", () => {
  const seen = new Map([["p1", { count: 1, last: NOW - HOUR }]]);
  assert.deepEqual(order([post("p1", "a", 2), post("p2", "b", 3)], signals({ seen })), ["p2", "p1"]);
});

test("a refresh brings something new to the top", () => {
  const rows = [post("new", "a", 0.5), post("older", "b", 4)];
  assert.equal(order(rows)[0], "new");
  // Shown once, a few minutes ago: the next refresh leads with the other post.
  const seen = new Map([["new", { count: 1, last: NOW - 0.5 * HOUR }]]);
  assert.equal(order(rows, signals({ seen }))[0], "older");
});

test("a post shown long ago counts for less than one shown just now", () => {
  const rows = [post("x", "a", 2)];
  const recent = feedScore(rows[0], signals({ seen: new Map([["x", { count: 3, last: NOW - HOUR }]]) }), NOW);
  const old = feedScore(rows[0], signals({ seen: new Map([["x", { count: 3, last: NOW - 3 * 24 * HOUR }]]) }), NOW);
  assert.ok(old > recent);
});

test("someone you have matched with comes before a stranger of the same age", () => {
  const rows = [post("stranger", "s", 5), post("match", "m", 5)];
  assert.deepEqual(order(rows, signals({ matched: new Set(["m"]) })), ["match", "stranger"]);
});

test("likes and comments lift a post", () => {
  const rows = [post("plain", "a", 5), post("liked", "b", 5)];
  assert.deepEqual(order(rows, signals({ likes: new Map([["liked", 20]]) })), ["liked", "plain"]);
});

test("engaging with an author lately lifts their posts", () => {
  const rows = [post("other", "a", 5), post("theirs", "b", 5)];
  assert.deepEqual(order(rows, signals({ affinity: new Map([["b", 20]]) })), ["theirs", "other"]);
});

test("a daily poster's post scores a little higher", () => {
  const row = post("p", "d", 5);
  const boosted = feedScore(row, signals({ dailyAuthors: new Set(["d"]) }), NOW);
  const plain = feedScore(row, signals({ dailyAuthors: new Set() }), NOW);
  assert.ok(boosted > plain);
});

test("one author is not shown twice in a row when others are there", () => {
  const rows = [post("a1", "a", 1), post("a2", "a", 2), post("b1", "b", 3)];
  assert.deepEqual(order(rows), ["a1", "b1", "a2"]);
});

test("the feed still ranks when the signals are empty", () => {
  const rows = [post("one", "a", 1), post("two", "b", 2), post("three", "c", 3)];
  assert.deepEqual(order(rows), ["one", "two", "three"]);
});

test("the cursor carries the page and the time the ranking was taken", () => {
  assert.deepEqual(parseFeedCursor("o:20:1765699200000"), { offset: 20, snapshot: 1765699200000 });
  const old = parseFeedCursor("o:10");
  assert.equal(old.offset, 10);
  assert.ok(Math.abs(old.snapshot - Date.now()) < 5000);
  assert.equal(parseFeedCursor("junk").offset, 0);
  assert.equal(parseFeedCursor(undefined).offset, 0);
});

test("the cursor pattern takes the old form and the new one", () => {
  assert.ok(CURSOR.test("o:10"));
  assert.ok(CURSOR.test("o:10:1765699200000"));
  assert.ok(!CURSOR.test("o:10:123"));
});
