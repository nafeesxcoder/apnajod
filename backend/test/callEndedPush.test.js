const test = require("node:test");
const assert = require("node:assert/strict");
const { messagesFor } = require("../src/services/pushService");

test("a call that ended goes to the phones as data only, so their call service stops ringing", () => {
  const messages = messagesFor(
    [
      { token: "ExponentPushToken[android]", platform: "android", call_ringtone: null },
      { token: "ExponentPushToken[ios]", platform: "ios", call_ringtone: null },
    ],
    { type: "call_ended", callId: "call-1" },
  );
  // No title or body: a title would make Android show a notification of its own.
  // iPhones get nothing, since they never ring from a push.
  assert.deepEqual(messages, [
    {
      to: "ExponentPushToken[android]",
      data: { type: "call_ended", callId: "call-1" },
      priority: "high",
      ttl: 60,
    },
  ]);
});
