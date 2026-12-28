/** MySQL 8 refuses a number bound to LIMIT ("ER_WRONG_ARGUMENTS"), so it is written into the SQL. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

test("no query binds its LIMIT or OFFSET", () => {
  const src = path.join(__dirname, "..", "src");
  const bad = fs
    .readdirSync(src, { recursive: true })
    .filter((file) => file.endsWith(".js"))
    .filter((file) => /\b(LIMIT|OFFSET)\s+\?/.test(fs.readFileSync(path.join(src, file), "utf8")));
  assert.deepEqual(bad, []);
});
