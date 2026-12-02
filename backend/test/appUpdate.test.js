const test = require("node:test");
const assert = require("node:assert/strict");
const { updateFor, LATEST_VERSION_CODE, MIN_VERSION_CODE } = require("../src/services/appUpdate");

test("the newest version is told there is no update", () => {
  assert.equal(updateFor(LATEST_VERSION_CODE).update, "none");
});

test("an older version is offered the update, but can still use the app", () => {
  assert.equal(updateFor(LATEST_VERSION_CODE - 1).update, "optional");
  assert.equal(updateFor(3).update, "optional");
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
  const info = updateFor(3);
  assert.equal(info.latest, LATEST_VERSION_CODE);
  assert.match(info.storeUrl, /play\.google\.com\/store\/apps\/details\?id=com\.apnajoda\.app/);
});
