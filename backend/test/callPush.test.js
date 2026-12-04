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

test("an Android phone gets the call as data only, so the app's call service rings it", async () => {
  const pushService = require("../src/services/pushService");
  const messages = pushService.messagesFor(
    [
      { token: "ExponentPushToken[a]", platform: "android", call_ringtone: "sitar" },
      { token: "ExponentPushToken[b]", platform: null, call_ringtone: null },
    ],
    { title: "Riya", body: "Incoming audio call", type: "incoming_call", callId: "call-1", callerName: "Riya" },
  );
  for (const message of messages) {
    // A title makes it an FCM notification that Android shows silently, never waking the call service.
    assert.equal(message.title, undefined);
    assert.equal(message.body, undefined);
    assert.equal(message.channelId, undefined);
    assert.equal(message.sound, undefined);
    assert.equal(message.priority, "high");
    assert.equal(message.ttl, 60);
    assert.equal(message.data.type, "incoming_call");
    assert.equal(message.data.callId, "call-1");
    assert.equal(message.data.callerName, "Riya");
  }
  assert.equal(messages[0].to, "ExponentPushToken[a]");
  assert.equal(messages[0].data.ringtone, "sitar");
  assert.equal(messages[1].data.ringtone, "soft_bell");
});

test("an iPhone still gets the call with a title on its ringtone's channel", async () => {
  const pushService = require("../src/services/pushService");
  const [message] = pushService.messagesFor(
    [{ token: "ExponentPushToken[i]", platform: "ios", call_ringtone: "sitar" }],
    { title: "Riya", body: "Incoming audio call", type: "incoming_call", callId: "call-1" },
  );
  assert.equal(message.title, "Riya");
  assert.equal(message.channelId, "incoming_calls_sitar");
  assert.equal(message.data.ringtone, "sitar");
});
