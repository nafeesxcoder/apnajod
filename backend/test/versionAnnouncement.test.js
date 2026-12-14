const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

/**
 * The once-per-version push to every phone.
 *
 * The database and Expo are stubbed, so these run anywhere. What they pin: a new
 * version goes out once, to every phone, in batches; a version with no "what's new"
 * text sends nothing; a version already claimed sends nothing; and phones Expo says
 * are gone are forgotten.
 */
function loadAnnouncement() {
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request.endsWith("config/db")) return { query: async () => [] };
    return original.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve("../src/services/versionAnnouncement")];
    return require("../src/services/versionAnnouncement");
  } finally {
    Module._load = original;
  }
}

const { announceNewRelease, announcementText } = loadAnnouncement();

function fakeDb({ last = 16, tokens = [], claimed = true } = {}) {
  const sqls = [];
  const deleted = [];
  let announced = last;
  const run = async (sql, params = []) => {
    sqls.push(sql);
    if (sql.includes("MAX(version_code)")) return [{ last: announced }];
    if (sql.startsWith("INSERT IGNORE")) {
      if (!claimed) return { affectedRows: 0 };
      announced = params[0];
      return { affectedRows: 1 };
    }
    if (sql.startsWith("DELETE FROM device_push_tokens")) {
      deleted.push(...params);
      return { affectedRows: params.length };
    }
    if (sql.includes("FROM device_push_tokens")) {
      const after = params[0];
      return tokens
        .map((row) => row.token)
        .filter((token) => token > after)
        .sort()
        .slice(0, 500)
        .map((token) => ({ token }));
    }
    throw new Error(`unexpected SQL: ${sql}`);
  };
  return { run, sqls, deleted };
}

function fakeFetch(answer = (messages) => ({ data: messages.map(() => ({ status: "ok" })) })) {
  const batches = [];
  const fetchImpl = async (url, options) => {
    const messages = JSON.parse(options.body);
    batches.push(messages);
    return { json: async () => answer(messages) };
  };
  return { fetchImpl, batches };
}

const WHATS_NEW = JSON.stringify({
  16: [{ icon: "call", title: "Old thing", text: "" }],
  17: [
    { icon: "albums", title: "One", text: "a" },
    { icon: "call", title: "Two", text: "b" },
    { icon: "time", title: "Three", text: "c" },
    { icon: "sparkles", title: "Four", text: "d" },
  ],
});
const readFile = () => WHATS_NEW;

const phones = (count) =>
  Array.from({ length: count }, (_, index) => ({ token: `ExponentPushToken[t${String(index).padStart(4, "0")}]` }));

test("the text names the first three features and counts the rest", () => {
  assert.deepStrictEqual(announcementText([{ title: "One" }, { title: "Two" }]), {
    title: "New in Apnajoda",
    body: "One · Two",
  });
  assert.strictEqual(
    announcementText([{ title: "One" }, { title: "Two" }, { title: "Three" }, { title: "Four" }]).body,
    "One · Two · Three and 1 more",
  );
});

test("nothing is sent when the latest version is already announced", async () => {
  const db = fakeDb({ last: 17, tokens: phones(3) });
  const { fetchImpl, batches } = fakeFetch();
  const result = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  assert.strictEqual(result.sent, 0);
  assert.strictEqual(result.reason, "no newer version");
  assert.strictEqual(batches.length, 0);
});

test("a new version goes to every phone once, in batches of 100", async () => {
  const db = fakeDb({ last: 16, tokens: phones(250) });
  const { fetchImpl, batches } = fakeFetch();
  const result = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  assert.strictEqual(result.sent, 250);
  assert.deepStrictEqual(batches.map((batch) => batch.length), [100, 100, 50]);
  const first = batches[0][0];
  assert.strictEqual(first.title, "New in Apnajoda");
  assert.strictEqual(first.body, "One · Two · Three and 1 more");
  assert.deepStrictEqual(first.data, { type: "app_update", versionCode: 17 });
});

test("a second run after a send does not send again", async () => {
  const db = fakeDb({ last: 16, tokens: phones(5) });
  const { fetchImpl, batches } = fakeFetch();
  await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  const again = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  assert.strictEqual(again.sent, 0);
  assert.strictEqual(batches.length, 1);
});

test("another server that already claimed the version stops this one", async () => {
  const db = fakeDb({ last: 16, tokens: phones(5), claimed: false });
  const { fetchImpl, batches } = fakeFetch();
  const result = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  assert.strictEqual(result.reason, "already announced 17");
  assert.strictEqual(batches.length, 0);
});

test("a version with no what's new text is skipped and not recorded", async () => {
  const db = fakeDb({ last: 16, tokens: phones(5) });
  const { fetchImpl, batches } = fakeFetch();
  const noText = () => JSON.stringify({ 16: [{ icon: "call", title: "Old thing", text: "" }] });
  const result = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile: noText });
  assert.strictEqual(result.reason, "no what's new text for 17");
  assert.strictEqual(batches.length, 0);
  assert.ok(!db.sqls.some((sql) => sql.startsWith("INSERT IGNORE")));
});

test("phones Expo says no longer have the app are forgotten", async () => {
  const tokens = phones(3);
  const db = fakeDb({ last: 16, tokens });
  const { fetchImpl } = fakeFetch(() => ({
    data: [
      { status: "ok" },
      { status: "error", details: { error: "DeviceNotRegistered" } },
      { status: "ok" },
    ],
  }));
  const result = await announceNewRelease({ latest: 17, query: db.run, fetchImpl, readFile });
  assert.strictEqual(result.sent, 2);
  assert.deepStrictEqual(db.deleted, [tokens[1].token]);
});
