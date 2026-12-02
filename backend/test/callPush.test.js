const test = require("node:test");
const assert = require("node:assert/strict");
const { expoMessages } = require("../src/services/pushService");

test("an incoming call rings on the calls channel, with Accept, Decline and Reply", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], {
    title: "Riya",
    body: "Incoming audio call",
    type: "incoming_call",
    callId: "call-1",
    callerId: "user-2",
    callerName: "Riya",
    mode: "audio",
  });
  assert.equal(message.channelId, "incoming_calls");
  assert.equal(message.categoryId, "incoming_call");
  assert.equal(message.priority, "high");
  assert.equal(message.ttl, 60);
  assert.equal(message.data.callId, "call-1");
  assert.equal(message.data.categoryId, "incoming_call");
  assert.equal(message.data.callerId, "user-2");
  assert.equal(message.data.type, "incoming_call");
});

test("an ordinary message keeps the default channel and no call category", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], {
    title: "Riya",
    body: "Hi",
    conversationId: "c-1",
  });
  assert.equal(message.channelId, "default");
  assert.equal(message.categoryId, undefined);
  assert.equal(message.ttl, undefined);
});

test("a silent chat stays on the quiet channel", () => {
  const [message] = expoMessages(["ExponentPushToken[abc]"], { title: "Riya", body: "Hi", silent: true });
  assert.equal(message.channelId, "quiet");
  assert.equal(message.sound, null);
});
