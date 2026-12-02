const test = require("node:test");
const assert = require("node:assert/strict");
const { callChannelFor } = require("../src/services/pushService");

test("a call rings on the channel of the ringtone that phone chose", () => {
  assert.equal(callChannelFor("soft_bell"), "incoming_calls_soft_bell");
  assert.equal(callChannelFor("classic"), "incoming_calls_classic");
});

test("no ringtone, the custom file, or anything unknown: the default call channel", () => {
  assert.equal(callChannelFor(null), "incoming_calls");
  assert.equal(callChannelFor(undefined), "incoming_calls");
  assert.equal(callChannelFor("custom"), "incoming_calls");
  assert.equal(callChannelFor("../evil"), "incoming_calls");
});
