/**
 * Suspensions: an admin can suspend an account for a set number of hours (it lifts by
 * itself), or until they restore it.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { MAX_SUSPEND_HOURS, parseSuspendHours, suspensionState, suspendedMessage } = require("../src/utils/suspension");

test("the admin's hours: nothing or 0 is open-ended, whole hours up to a year", () => {
  assert.deepEqual(parseSuspendHours(undefined), { ok: true, hours: null });
  assert.deepEqual(parseSuspendHours(null), { ok: true, hours: null });
  assert.deepEqual(parseSuspendHours(""), { ok: true, hours: null });
  assert.deepEqual(parseSuspendHours(0), { ok: true, hours: null });
  assert.deepEqual(parseSuspendHours("0"), { ok: true, hours: null });
  assert.deepEqual(parseSuspendHours(24), { ok: true, hours: 24 });
  assert.deepEqual(parseSuspendHours("72"), { ok: true, hours: 72 });
  assert.equal(MAX_SUSPEND_HOURS, 8760);
  assert.equal(parseSuspendHours(MAX_SUSPEND_HOURS).ok, true);
});

test("anything else is refused", () => {
  for (const bad of [0.5, -1, MAX_SUSPEND_HOURS + 1, "abc", "1.5", NaN, Infinity]) {
    assert.equal(parseSuspendHours(bad).ok, false, `expected ${bad} to be refused`);
  }
});

test("a suspension with no end stays on until an admin lifts it", () => {
  assert.deepEqual(suspensionState({ status: "suspended", suspendedUntil: null, expired: false }), {
    suspended: true,
    until: null,
  });
});

test("a timed suspension is on until its end, then it is lifted", () => {
  const until = new Date(Date.now() + 3600 * 1000);
  const on = suspensionState({ status: "suspended", suspendedUntil: until, expired: false });
  assert.equal(on.suspended, true);
  assert.equal(on.until.getTime(), until.getTime());
  assert.deepEqual(suspensionState({ status: "suspended", suspendedUntil: until, expired: true }), {
    suspended: false,
    until: null,
  });
});

test("an active account is never suspended", () => {
  assert.equal(suspensionState({ status: "active", suspendedUntil: null, expired: false }).suspended, false);
});

test("the member is told when a timed suspension ends", () => {
  assert.equal(suspendedMessage(null), "This account has been suspended.");
  const message = suspendedMessage(new Date(Date.UTC(2026, 11, 20, 6, 0, 0)));
  assert.match(message, /^This account is suspended until .+\.$/);
});

test("the expiry is checked in the database, and an expired one is lifted there", () => {
  const service = fs.readFileSync(path.join(__dirname, "../src/services/suspensionService.js"), "utf8");
  assert.match(service, /suspended_until <= NOW\(6\)\) AS expired/);
  assert.match(service, /SET status = 'active', suspended_until = NULL/);
});

test("the middleware and login both use the same check", () => {
  const auth = fs.readFileSync(path.join(__dirname, "../src/middleware/auth.js"), "utf8");
  const login = fs.readFileSync(path.join(__dirname, "../src/controllers/authController.js"), "utf8");
  assert.match(auth, /currentSuspension/);
  assert.match(login, /await currentSuspension\(user\.id\)/);
});

test("the admin can choose the hours, and the server checks them", () => {
  const admin = fs.readFileSync(path.join(__dirname, "../src/controllers/adminController.js"), "utf8");
  assert.match(admin, /parseSuspendHours\(req\.body\?\.hours\)/);
  const safety = fs.readFileSync(path.join(__dirname, "../src/services/safetyService.js"), "utf8");
  assert.match(safety, /suspended_until = DATE_ADD\(NOW\(6\), INTERVAL \? HOUR\)/);
});
