import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../storage";
import {
  addPendingMessage,
  chatsToSave,
  joinNewestPage,
  mergeChatMessageList,
  restoreUnsent,
  setSendState,
} from "./chatMessageList";

const msg = (id: string, createdAt: number, more: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  type: "text",
  text: id,
  createdAt,
  status: "sent",
  ...more,
});
const ids = (list: ChatMessage[]) => list.map((m) => m.id).join(" ");

describe("news from the server", () => {
  it("leaves an unchanged list, and unchanged messages, as they were", () => {
    const list = [msg("a", 1), msg("b", 2)];
    expect(mergeChatMessageList(list, [msg("a", 1)])).toBe(list);
    const next = mergeChatMessageList(list, [msg("b", 2, { text: "edited" })]);
    expect(next[0]).toBe(list[0]);
    expect(next[1]?.text).toBe("edited");
  });
  it("never takes a tick back", () => {
    expect(mergeChatMessageList([msg("a", 1, { status: "read" })], [msg("a", 1)])[0]?.status).toBe("read");
  });
});

describe("a message being sent", () => {
  it("is last at once, even when the phone's clock is behind", () => {
    const list = addPendingMessage([msg("a", 5000)], msg("mine", 10));
    expect(ids(list)).toBe("a mine");
    expect(ids(mergeChatMessageList(list, [msg("b", 6000)]))).toBe("a b mine");
  });
  it("becomes the server's copy when it lands, and a late failure does not undo that", () => {
    const landed = mergeChatMessageList(addPendingMessage([], msg("mine", 10)), [msg("mine", 5001)]);
    expect(landed[0]?.sendState).toBeUndefined();
    expect(setSendState(landed, "mine", "waiting")[0]?.sendState).toBeUndefined();
  });
  it("tried again, it is there once", () => {
    const waiting = setSendState(addPendingMessage([], msg("mine", 10)), "mine", "waiting");
    expect(addPendingMessage(waiting, waiting[0]!)).toHaveLength(1);
  });
});

describe("opening a chat", () => {
  it("does not leave a hole between saved messages and the newest page", () => {
    const saved = [msg("old", 1), msg("unsent", 2, { sendState: "failed" })];
    expect(ids(joinNewestPage(saved, [msg("x", 50), msg("y", 51)], 2))).toBe("unsent x y");
  });
  it("keeps saved messages the page reaches back to, or when it is the whole chat", () => {
    expect(ids(joinNewestPage([msg("a", 1), msg("b", 2)], [msg("b", 2), msg("c", 3)], 2))).toBe("a b c");
    expect(ids(joinNewestPage([msg("a", 1)], [msg("c", 3)], 2))).toBe("a c");
  });
});

describe("what the phone keeps", () => {
  it("is the end of a long chat, and everything not sent", () => {
    const long = [msg("unsent", 0, { sendState: "failed" }), ...Array.from({ length: 100 }, (_, i) => msg(`m${i}`, i + 1))];
    const saved = chatsToSave({ riya: long }).riya!;
    expect(saved).toHaveLength(61);
    expect(saved[0]?.id).toBe("unsent");
    expect(saved.at(-1)?.id).toBe("m99");
  });
  it("sends a message again after a restart, but asks about one from days ago", () => {
    const day = 24 * 60 * 60 * 1000;
    expect(restoreUnsent(msg("a", 0, { sendState: "sending" }), 1000).sendState).toBe("waiting");
    expect(restoreUnsent(msg("a", 0, { sendState: "waiting" }), 2 * day).sendState).toBe("failed");
    expect(restoreUnsent(msg("a", 0), 2 * day).sendState).toBeUndefined();
  });
});
