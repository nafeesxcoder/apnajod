import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { MENTION_TONES, mentionItem, nextMentionTone } from "./editor/model";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("an @mention sticker: @username on a gradient, changed by tapping it", () => {
  it("tapping cycles through the gradients and comes back to the first", () => {
    expect(nextMentionTone(0)).toBe(1);
    expect(nextMentionTone(MENTION_TONES.length - 1)).toBe(0);
    expect(nextMentionTone(undefined)).toBe(1);
  });

  it("a new mention starts on the first gradient", () => {
    expect(mentionItem({ userId: "u1", username: "riya" }).tone).toBe(0);
  });

  it("the sticker is drawn on the gradient with white @username text", () => {
    const sticker = read("LiveSticker.tsx");
    expect(sticker).toContain("<LinearGradient");
    // Android can't draw children inside LinearGradient, so it must stay a self-closing background layer.
    expect(sticker).toMatch(/<LinearGradient[^>]*\/>/);
    expect(sticker).toContain("MENTION_TONES[(item.tone ?? 0) % MENTION_TONES.length]");
    expect(sticker).toContain('color: "#FFFFFF"');
    expect(sticker).toContain("@{item.username}");
  });

  it("stickers sit in a box with real height, so Android doesn't measure their text 0 tall", () => {
    const layers = read("editor/layers.tsx");
    expect(layers).toContain("top: pose.y * frame.height - frame.height,");
    expect(layers).toContain("height: frame.height * 2,");
    const viewer = read("StoryViewer.tsx");
    expect(viewer).toContain("top: sticker.y * fh - fh, width: fw * 2, height: fh * 2,");
    expect(viewer).not.toContain("height: 0, alignItems");
  });

  it("the editor changes the gradient when the sticker is tapped", () => {
    const editor = read("editor/StoryEditor.tsx");
    expect(editor).toContain('else if (tapped?.kind === "mention") {');
    expect(editor).toContain("commit(updateItem(stateRef.current, id, { tone: nextMentionTone(tapped.tone) }));");
  });
});
