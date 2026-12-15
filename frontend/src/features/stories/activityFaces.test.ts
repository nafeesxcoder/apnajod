import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Share: {}, Alert: {} }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("../../api/chatApi", () => ({ chatApi: {} }));
vi.mock("../../api/storyApi", () => ({ storyApi: {} }));
vi.mock("../../theme", () => ({ fonts: {} }));
vi.mock("../../layout/keyboardBehavior", () => ({ keyboardBehavior: "padding" }));
vi.mock("./StoryGlass", () => ({ GlassSurface: () => null }));

import { latestViewers } from "./StoryReplyBar";

const person = (userId: string) => ({ at: "", liked: false, user: { userId, username: userId, name: userId, avatarUrl: null } });
const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("your story's Activity button shows who saw it, like Instagram", () => {
  it("takes the newest 3 viewers, each once", () => {
    expect(latestViewers([person("a"), person("b"), person("a"), person("c"), person("d")]).map((v) => v.userId)).toEqual(["a", "b", "c"]);
    expect(latestViewers([person("a")]).map((v) => v.userId)).toEqual(["a"]);
    expect(latestViewers([])).toEqual([]);
  });

  it("shows the faces in place of the Activity icon once someone has seen it", () => {
    const bar = read("StoryReplyBar.tsx");
    expect(bar).toContain(".responses(accessToken, storyId)");
    expect(bar).toContain('item.label === "Activity" && faces.length > 0 ? (');
    expect(bar).toContain("<ViewerFaces faces={faces} />");
    expect(read("StoryViewer.tsx")).toContain("<OwnStoryBar storyId={story.id} accessToken={accessToken}");
  });

  it("lists viewers like Instagram, each with a menu (block, hide your story, view profile) and send", () => {
    const sheet = read("StoryResponses.tsx");
    expect(sheet).toContain("<ViewerRow");
    expect(sheet).toContain('{ label: "Block", danger: true, run: () => block(menuFor) },');
    expect(sheet).toContain('hidden.has(menuFor.userId) ? "Show your story" : "Hide your story"');
    expect(sheet).toContain("storyApi.hideFrom(accessToken, user.userId)");
    expect(sheet).toContain("safetyApi.block(accessToken, user.userId)");
    expect(sheet).toContain(".sendMessage(accessToken, sendTo.userId, {");
    expect(read("StoryViewer.tsx")).toContain("onOpenProfile={(userId) => {");
  });
});
