const test = require("node:test");
const assert = require("node:assert/strict");
const { pageOptions } = require("../src/services/chatService");

test("no limit or cursor asks for no page, so the whole thread still comes back", () => {
  assert.deepEqual(pageOptions({}), { limit: undefined, beforeMs: undefined });
  assert.deepEqual(pageOptions(undefined), { limit: undefined, beforeMs: undefined });
});

test("a page size and a cursor from the query string are read as numbers", () => {
  assert.deepEqual(pageOptions({ limit: "30", before: "1700000000000" }), {
    limit: 30,
    beforeMs: 1700000000000,
  });
});

test("a page size is capped, so one request cannot pull the whole thread", () => {
  assert.equal(pageOptions({ limit: "5000" }).limit, 100);
});

test("a junk, zero or negative page size is ignored rather than returning nothing", () => {
  for (const limit of ["abc", "0", "-3", "2.5", "", null]) {
    assert.equal(pageOptions({ limit }).limit, undefined, `limit ${JSON.stringify(limit)}`);
  }
});

test("a junk or missing cursor means the newest page, not an empty one", () => {
  for (const before of ["abc", "0", "-1", "", null, undefined]) {
    assert.equal(pageOptions({ limit: "30", before }).beforeMs, undefined);
  }
});
