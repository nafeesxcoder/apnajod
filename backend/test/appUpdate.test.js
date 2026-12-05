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

test("the update popup gets the release's What's new lines from the server", () => {
  const { updateFor, whatsNew } = require("../src/services/appUpdate");
  const notes = updateFor(5, 13).notes;
  assert.ok(notes.length >= 1 && notes.length <= 6);
  for (const note of notes) {
    assert.equal(typeof note.icon, "string");
    assert.ok(note.title.length > 0);
  }
  // Nothing to update: no list.
  assert.deepEqual(updateFor(13, 13).notes, []);
  // Bad lines are skipped, a broken file gives none, at most twelve.
  assert.deepEqual(whatsNew(() => '[{"title":"A"},{"text":"no title"},null]'), [{ icon: "sparkles", title: "A", text: "" }]);
  assert.deepEqual(whatsNew(() => "not json"), []);
  assert.equal(whatsNew(() => JSON.stringify(Array.from({ length: 15 }, (_, i) => ({ title: `T${i}` })))).length, 12);
});
