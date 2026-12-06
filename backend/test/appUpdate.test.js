const test = require("node:test");
const assert = require("node:assert/strict");
const { updateFor, LATEST_VERSION_CODE, MIN_VERSION_CODE } = require("../src/services/appUpdate");

test("the newest version is told there is no update", () => {
  assert.equal(updateFor(LATEST_VERSION_CODE).update, "none");
  assert.equal(updateFor(10, 10).update, "none");
});

test("an older version is offered the update, but can still use the app", () => {
  assert.equal(updateFor(9, 10).update, "optional");
  assert.equal(updateFor(3, 10).update, "optional");
});

test("a version below the minimum must update", () => {
  if (MIN_VERSION_CODE > 1) assert.equal(updateFor(MIN_VERSION_CODE - 1).update, "required");
});

test("a request without a usable version code (web, or none sent) gets no popup", () => {
  assert.equal(updateFor(undefined).update, "none");
  assert.equal(updateFor("abc").update, "none");
  assert.equal(updateFor(0).update, "none");
});

test("the popup always has the store link and the latest version code", () => {
  const info = updateFor(3, 10);
  assert.equal(info.latest, 10);
  assert.match(info.storeUrl, /play\.google\.com\/store\/apps\/details\?id=com\.apnajoda\.app/);
});

test("the latest version comes from the app's own app.json, so a release needs no number edited by hand", () => {
  const { latestVersionCode } = require("../src/services/appUpdate");
  const appJson = (code) => () => JSON.stringify({ expo: { android: { versionCode: code } } });
  assert.equal(latestVersionCode({}, appJson(11)), 11);
  // The environment wins, to hold a release back or push it.
  assert.equal(latestVersionCode({ APP_LATEST_VERSION_CODE: "9" }, appJson(11)), 9);
  // No app.json (or a broken one): the fallback.
  assert.equal(latestVersionCode({}, () => { throw new Error("missing"); }), 7);
  assert.equal(latestVersionCode({}, () => "{not json"), 7);
});

test("a phone on an older build than app.json says is offered the update", () => {
  assert.equal(updateFor(10, 11).update, "optional");
  assert.equal(updateFor(11, 11).update, "none");
  assert.equal(updateFor(12, 11).update, "none");
});

test("the update popup says what is new in each version it is getting, newest first", () => {
  const { updateFor, whatsNew, LATEST_VERSION_CODE } = require("../src/services/appUpdate");
  const file = () => JSON.stringify({ "13": [{ title: "Old" }], "14": [{ title: "New" }] });
  // Only the releases above the installed one.
  assert.deepEqual(whatsNew(file, 13, 14).map((n) => n.title), ["New"]);
  assert.deepEqual(whatsNew(file, 12, 14).map((n) => n.title), ["New", "Old"]);
  assert.deepEqual(whatsNew(file, 14, 14), []);
  // A release above the latest one is not shown yet.
  assert.deepEqual(whatsNew(file, 12, 13).map((n) => n.title), ["Old"]);
  // Bad lines are skipped; a broken file, or a list instead of versions, gives none; at most twelve.
  assert.deepEqual(whatsNew(() => JSON.stringify({ "14": [{ title: "A" }, { text: "no title" }, null] })), [{ icon: "sparkles", title: "A", text: "" }]);
  assert.deepEqual(whatsNew(() => "not json"), []);
  assert.deepEqual(whatsNew(() => JSON.stringify([{ title: "A" }])), []);
  assert.equal(whatsNew(() => JSON.stringify({ "14": Array.from({ length: 15 }, (_, i) => ({ title: `T${i}` })) })).length, 12);
  // The popup for an update lists that release's own lines, with an icon and a title.
  const notes = updateFor(13, 14).notes;
  assert.ok(notes.length >= 1 && notes.length <= 12);
  for (const note of notes) {
    assert.equal(typeof note.icon, "string");
    assert.ok(note.title.length > 0);
  }
  // Nothing to update: no list.
  assert.deepEqual(updateFor(14, 14).notes, []);
  // Every release ships with its What's new lines: the newest one has some.
  assert.ok(whatsNew(undefined, LATEST_VERSION_CODE - 1, LATEST_VERSION_CODE).length >= 1);
});
