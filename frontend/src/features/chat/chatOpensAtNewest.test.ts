import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const chat = readFileSync(join(__dirname, "ChatFeature.tsx"), "utf8").replace(/\r\n/g, "\n");

describe("a chat opens on its newest message", () => {
  it("stays at the bottom while a long chat is still being laid out", () => {
    const resized = chat.slice(chat.indexOf("onContentSizeChange={(_width, height)"));
    const pin = resized.indexOf("if (Date.now() < openingUntil.current) {\n                messagesRef.current?.scrollToEnd({ animated: false });");
    expect(pin).toBeGreaterThan(0);
    expect(pin).toBeLessThan(resized.indexOf("if (!nearBottomRef.current) return;"));
    expect(chat).toContain("if (atBottom || (!opening && Date.now() > followingBottomUntil.current))");
  });

  it("looks again while opening, in case a move came before the list was drawn", () => {
    expect(chat).toMatch(/openingTimers\.current = \[[\d, ]+\]\.map/);
    expect(chat).toContain("openingTimers.current.forEach(clearTimeout)");
  });

  it("lets go as soon as the person scrolls, or jumps to a message", () => {
    expect(chat).toMatch(/onScrollBeginDrag=\{\(\) => \{\s*openingUntil\.current = 0;/);
    expect(chat).toMatch(/nearBottomRef\.current = false;\s*openingUntil\.current = 0;/);
  });
});
