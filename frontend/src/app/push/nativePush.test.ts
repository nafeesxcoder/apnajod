import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pushTarget } from "./nativePush";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");
const native = read("nativePush.native.ts");
const app = read("../MilaanApp.tsx");
const config = read("../../../app.config.ts");
const appJson = JSON.parse(read("../../../app.json")).expo;

describe("notifications in the phone app", () => {
  it("opens the chat or post a tapped notification is about", () => {
    expect(pushTarget({ conversationId: "u1", postId: "p1" })).toEqual({ chat: "u1" });
    expect(pushTarget({ postId: "p1" })).toEqual({ post: "p1" });
    expect(pushTarget(null)).toEqual({});
    expect(native).toContain("Notifications.getLastNotificationResponseAsync()");
  });

  it("asks for permission, then sends the phone's Expo token to the server", () => {
    expect(native).toContain("await Notifications.requestPermissionsAsync()");
    expect(native).toContain("await pushApi.saveDeviceToken(accessToken, token, Platform.OS, ringtoneForCalls());");
    expect(native).toContain("incoming_calls_${r.key}");
  });

  it("starts with the session and lets go of the phone on sign-out", () => {
    expect(app).toContain("return startNativePush(accessToken, {");
    expect(app).toContain("if (accessToken) await forgetNativePush(accessToken);");
  });

  it("builds with Firebase from EAS, never from git", () => {
    expect(config).toContain("process.env.GOOGLE_SERVICES_JSON ||");
    expect(read("../../../.gitignore")).toContain("google-services.json");
    expect(JSON.stringify(appJson.plugins)).toContain("expo-notifications");
  });
});

describe("chat", () => {
  it("shows the time under a big emoji in grey (it has no bubble)", () => {
    // A festival wish card has no bubble either.
    expect(read("../../features/chat/ChatFeature.tsx")).toContain('mine && !emojiOnly && !isJustEmoji && message.type !== "festival"');
  });
});

describe("story notifications", () => {
  it("open the stories of the person they are about", () => {
    expect(pushTarget({ storyUserId: "u9" })).toEqual({ story: "u9" });
  });
});

describe("replying from a chat notification", () => {
  const src = native;

  it("gives chat notifications a Reply box that does not open the app", () => {
    const at = src.indexOf("setNotificationCategoryAsync(CHAT_CATEGORY");
    expect(at).toBeGreaterThan(0);
    const block = src.slice(at, at + 400);
    expect(block).toContain('identifier: "reply"');
    expect(block).toContain("textInput");
    expect(block).toContain("opensAppToForeground: false");
    expect(src).toContain('const CHAT_CATEGORY = "chat_message";');
  });

  it("sends the typed reply to that chat once and closes the notification", () => {
    const fn = src.slice(src.indexOf("export function sendNotificationReply"));
    expect(fn).toContain("data.conversationId");
    expect(fn).toContain("chatApi.sendMessage(accessToken, peerId, message)");
    expect(fn).toContain("sentReplies.has(key)");
    expect(fn).toContain("dismissNotificationAsync(request.identifier)");
  });

  it("a reply from a chat notification is sent, not opened", () => {
    const handler = src.slice(src.indexOf("const handleResponse"));
    const replyAt = handler.indexOf("sendNotificationReply(accessToken, response)");
    expect(replyAt).toBeGreaterThan(0);
    expect(replyAt).toBeLessThan(handler.indexOf("open(data)"));
  });
});
