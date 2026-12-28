import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { EMPTY_STATE, addItem, isLive, liveStickers, mentionItem } from "./editor/model";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("a story someone mentioned you in: Add to your story, as on Instagram", () => {
  it("starts the editor with the poster's @mention already on the photo, placed where the server places one", () => {
    const item = mentionItem({ userId: "u9", username: "riya" });
    expect(item).toMatchObject({ kind: "mention", userId: "u9", username: "riya", x: 0.5, y: 0.7, scale: 1, rotation: 0 });
    expect(isLive(item)).toBe(true);
    expect(liveStickers(addItem(EMPTY_STATE, item)).map((s) => s.kind)).toEqual(["mention"]);
  });

  it("opens the story editor with the photo; nothing is posted until Share", () => {
    const card = read("../chat/StoryMentionCard.tsx");
    expect(card).toContain("openStoryEditorWith({");
    expect(card).not.toContain("addMentionedStory");
    const editor = read("editor/StoryEditor.tsx");
    expect(editor).toContain("const start = photo.mention ? addItem(EMPTY_STATE, mentionItem(photo.mention)) : EMPTY_STATE;");
    expect(editor).toContain("await storyApi.create(accessToken, uri, state.music, liveStickers(state), audience, photo.mention?.storyId);");
  });

  it("labels the card on each side the way Instagram does", () => {
    const card = read("../chat/StoryMentionCard.tsx");
    expect(card).toContain('"Mentioned you in their story"');
    expect(card).toContain('`You mentioned ${partnerName || "them"} in your story`');
    expect(card).toContain('accessibilityLabel="Add to your story"');
  });

  it("the chat gives the card the person in the chat and a way to Home", () => {
    const chat = read("../chat/ChatFeature.tsx");
    expect(chat).toContain("partnerName={match.name}");
    expect(chat).toContain('onOpenHome={() => actions.current.openHome()}');
    expect(chat).toContain('openHome: () => navigate("home")');
  });

  it("the server is told which story the new one was added from", () => {
    expect(read("../../api/storyApi.ts")).toContain('body.append("sharedFromStoryId", sharedFromStoryId);');
  });
});
