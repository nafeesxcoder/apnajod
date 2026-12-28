import { describe, expect, it } from "vitest";
import { applyMessageEdit, parseQuotedReply, plainMessageText, quotedReplyText } from "../../domain/chatExperience";
import type { ChatMessage } from "../../storage";
import { reactionPosition } from "./reactionPosition";

const message: ChatMessage = {
  id: "me-1", type: "text", mine: true, text: "See you at 5",
  status: "read", createdAt: 100, reactions: { partner: "❤️" },
};

describe("editing an existing chat bubble", () => {
  it("keeps its identity, original send time and reactions", () => {
    expect(applyMessageEdit(message, "  See you at 6  ", 200)).toEqual({
      ...message, text: "See you at 6", editedAt: 200,
    });
  });

  it("edits the reply body without dropping the quote or promoting its URL", () => {
    const text = quotedReplyText("p1", "https://example.com", "old text");
    const changed = applyMessageEdit({ ...message, text }, " new | text ");
    expect(parseQuotedReply(changed.text)).toEqual({
      parentId: "p1", quote: "https://example.com", body: "new | text",
    });
    expect(changed.linkPreview).toBeUndefined();
    expect(parseQuotedReply(quotedReplyText("p2", "this | that", "okay"))?.body).toBe("okay");
  });

  it("does not cut a long message in half when correcting the last word", () => {
    const body = "a".repeat(3998) + " b";
    expect(applyMessageEdit(message, body).text).toBe(body);
  });
});

describe("reaction row", () => {
  it("fits on a narrow phone for presses on either edge", () => {
    for (const x of [0, 320]) {
      const { left, width } = reactionPosition(x, 280, 320, 520, 24);
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left + width).toBeLessThanOrEqual(312);
    }
  });
  it("moves below the first bubble if the toolbar would hide it", () => {
    expect(reactionPosition(230, 115, 394, 512, 32).top).toBeGreaterThan(115);
  });
  it("keeps all buttons above the keyboard and chat input", () => {
    const { top } = reactionPosition(370, 500, 394, 510, 32);
    expect(top).toBeGreaterThanOrEqual(92);
    expect(top + 56).toBeLessThanOrEqual(510 - 64);
  });
});

describe("one-line previews", () => {
  it("shows the words, not the reply or game code", () => {
    expect(plainMessageText(quotedReplyText("p1", "old", "a | b"))).toBe("a | b");
    expect(plainMessageText("🎮REPLY|p1|Truth or Dare|Truth")).toBe("Truth");
    expect(plainMessageText("🎮GAME|Truth or Dare|Ask me")).toBe("Game: Truth or Dare");
    expect(plainMessageText("hello")).toBe("hello");
  });

  it("marks a long quote as cut", () => {
    const quote = parseQuotedReply(quotedReplyText("p1", "x".repeat(400), "ok"))?.quote ?? "";
    expect(quote).toHaveLength(160);
    expect(quote.endsWith("…")).toBe(true);
  });
});
