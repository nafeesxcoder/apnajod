import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { archivedCount, isArchivedNow, listOrder } from "../social/chatListOrder";

const read = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");
const chat = read("src/features/chat/ChatFeature.tsx");
const conv = (id: string, lastAt: number, extra: object = {}) =>
  ({ conversationId: id, user: { userId: id, username: id, name: id, avatarUrl: null, isPrivate: false }, lastMessage: null, lastAt, unread: 0, ...extra }) as any;

describe("chat settings that work", () => {
  it("puts pinned chats first and archived ones in their folder", () => {
    const items = [conv("a", 3), conv("b", 1, { pinned: true }), conv("c", 2, { archived: true })];
    expect(listOrder(items, false).map((c) => c.conversationId)).toEqual(["b", "a"]);
    expect(listOrder(items, true).map((c) => c.conversationId)).toEqual(["c"]);
    expect(archivedCount(items)).toBe(1);
    // The archive time is stamped by the server's clock, so the app does not send one.
    expect(chat).not.toContain("archivedAt: next ? Date.now()");
    expect(chat).toContain("Find it in Settings, under Archived chats.");
  });

  it("colours your bubbles, the send button and the background with the chat theme", () => {
    expect(chat).toContain("? { backgroundColor: accent || palette.navy, borderBottomRightRadius: 4 }");
    expect(chat).toContain("backgroundColor: activeTheme.accent,");
    // The message list sits on the app's own background: no accent wash over it.
    expect(chat).toContain('style={[\n              { backgroundColor: "transparent" },');
    // The messages' own background is cleared too, or it would cover the chosen picture.
    expect(chat).toContain('{ backgroundColor: "transparent" },');
  });

  it("has sound on or silent instead of ringtones a phone cannot play per chat", () => {
    expect(chat).toContain('accessibilityLabel={`Notification sound: ${label}`}');
    expect(chat).not.toContain('["Apnajoda Chime", "Soft Rose", "Classic", "Silent"]');
    expect(read("public/sw.js")).toContain("silent: !!data.silent,");
  });

  it("reports screenshots in the phone app, and hides the setting on the web", () => {
    expect(read("src/features/chat/screenshotWatch.ts")).toContain("export const screenshotDetection = false;");
    expect(read("src/features/chat/screenshotWatch.native.ts")).toContain("ScreenCapture.addScreenshotListener(onScreenshot)");
    expect(chat).toContain("void chatApi.screenshot(accessToken, conversationId)");
    expect(chat).toContain("{screenshotDetection && (");
  });

  it("a newer message undoes an archive, so the Archive toggle shows it as restored", () => {
    const messages = [{ createdAt: 150 }];
    expect(isArchivedNow({ conversationArchived: true, archivedAt: 100 }, messages)).toBe(false);
    expect(isArchivedNow({ conversationArchived: true, archivedAt: 200 }, messages)).toBe(true);
    expect(isArchivedNow({ conversationArchived: true }, messages)).toBe(true);
    expect(isArchivedNow({ conversationArchived: false, archivedAt: 200 }, messages)).toBe(false);
    expect(isArchivedNow(undefined, messages)).toBe(false);
    // A deleted message does not bring the chat back.
    expect(isArchivedNow({ conversationArchived: true, archivedAt: 100 }, [{ createdAt: 150, deletedForEveryone: true }])).toBe(true);
  });

  it("the Share in chat tray closes on the back button, not the chat", () => {
    expect(chat).toContain('import { useBackToClose } from "../../app/navigation/useBackToClose";');
    expect(chat).toContain("useBackToClose(showAttachments, () => {");
    // The Android app's back button: the tray isn't a Modal, so it has its own handler.
    expect(chat).toContain('if (!showAttachments || Platform.OS !== "android") return;');
    expect(chat).toContain('if (attachmentPage !== "main") setAttachmentPage("main");');
    expect(chat).toContain("else setShowAttachments(false);\n      return true;");
  });

  it("Kundli sits on the tray's first page, before More, with Gun Milan and setting your own Kundli", async () => {
    const { chatKundliAttachments, chatPrimaryAttachments } = await import("../../domain/featureFocus");
    expect(chatPrimaryAttachments.map((a) => a.id)).toEqual(["camera", "gallery", "games", "date", "kundli", "more"]);
    expect(chatKundliAttachments.map((a) => a.id)).toEqual(["gun-milan", "my-kundli", "back"]);
    expect(chat).toContain('setAttachmentPage("kundli");');
    expect(chat).toContain("openKundli(profileIdFor(match), match.name);");
    // The same editor Settings and Match Filters open.
    expect(chat).toContain("openKundliEditor();");
  });

  it("no longer lists sample profiles as your conversations", () => {
    expect(chat).not.toContain("function ConversationInboxSheet(");
    expect(chat).not.toContain('label: "Conversation inbox"');
  });
});
