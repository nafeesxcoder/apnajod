const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeDeclineKey, readDeclineKey, TTL_MS } = require("../src/services/callDeclineKey");

test("a fresh decline key reads back to its own call and callee", () => {
  const key = makeDeclineKey("call-1", "42", 1000);
  assert.deepEqual(readDeclineKey(key, 2000), { callId: "call-1", calleeId: "42" });
});

test("a decline key expires", () => {
  const key = makeDeclineKey("call-1", "42", 1000);
  assert.equal(readDeclineKey(key, 1000 + TTL_MS + 1), null);
});

test("a decline key cannot be moved to another call or callee", () => {
  const key = makeDeclineKey("call-1", "42", 1000);
  assert.equal(readDeclineKey(key.replace("call-1.", "call-2."), 2000), null);
  assert.equal(readDeclineKey(key.replace(".42.", ".43."), 2000), null);
});

test("a changed signature or a malformed key is refused", () => {
  const key = makeDeclineKey("call-1", "42", 1000);
  const last = key.slice(-1) === "0" ? "1" : "0";
  assert.equal(readDeclineKey(key.slice(0, -1) + last, 2000), null);
  assert.equal(readDeclineKey("not-a-key", 2000), null);
  assert.equal(readDeclineKey(undefined, 2000), null);
  assert.equal(readDeclineKey("", 2000), null);
});
