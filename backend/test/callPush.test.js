const test = require("node:test");
const assert = require("node:assert/strict");
const { expoMessages } = require("../src/services/pushService");

test("an incoming call shows as a ringing notification with a title on every app version", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], {
    title: "Riya",
    body: "Incoming audio call",
    type: "incoming_call",
    callId: "call-1",
    callerId: "user-2",
    callerName: "Riya",
    mode: "audio",
    ringtone: "soft_bell",
  });
  // A data-only call showed nothing on v10 (Expo hides our data in "body"), so it has a title again.
  assert.equal(message.title, "Riya");
  assert.equal(message.body, "Incoming audio call");
  assert.equal(message.channelId, "incoming_calls");
  assert.equal(message.categoryId, "incoming_call");
  assert.equal(message.data.categoryId, "incoming_call");
  assert.equal(message.priority, "high");
  assert.equal(message.ttl, 60);
  assert.equal(message.data.callId, "call-1");
  assert.equal(message.data.callerId, "user-2");
  assert.equal(message.data.type, "incoming_call");
  assert.equal(message.data.ringtone, "soft_bell");
});

test("an ordinary message keeps the default channel and a title", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], {
    title: "Riya",
    body: "Hi",
    conversationId: "c-1",
  });
  assert.equal(message.channelId, "default");
  assert.equal(message.title, "Riya");
  assert.equal(message.categoryId, undefined);
  assert.equal(message.ttl, undefined);
});

test("a silent chat stays on the quiet channel", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], { title: "Riya", body: "Hi", silent: true });
  assert.equal(message.channelId, "quiet");
  assert.equal(message.sound, null);
});

test("each phone's call rings on the channel of its own ringtone", async () => {
  const pushService = require("../src/services/pushService");
  const messages = pushService.messagesFor(
    [
      { token: "ExponentPushToken[a]", call_ringtone: "sitar" },
      { token: "ExponentPushToken[b]", call_ringtone: null },
    ],
    { title: "Riya", body: "Incoming audio call", type: "incoming_call", callId: "call-1" },
  );
  assert.equal(messages[0].channelId, "incoming_calls_sitar");
  assert.equal(messages[0].data.ringtone, "sitar");
  assert.equal(messages[1].channelId, "incoming_calls");
  assert.equal(messages[1].data.ringtone, "soft_bell");
});
