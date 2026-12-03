import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { FILTERS, cssFilter, filterColor } from "./filters";
import {
  EMPTY_STATE,
  addItem,
  addStroke,
  coverZoom,
  cropRect,
  NO_CROP,
  eraseAt,
  isEdited,
  outputSize,
  overTrash,
  photoRect,
  pushHistory,
  readableOn,
  removeItem,
  toFront,
  updateItem,
  wrapLines,
  type Item,
} from "./model";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");
const text = (id: string): Item => ({ id, kind: "text", text: id, font: "classic", color: "#FFFFFF", bg: "none", x: 0.5, y: 0.5, scale: 1, rotation: 0 });

describe("story editor", () => {
  it("knows an untouched photo from an edited one", () => {
    expect(isEdited(EMPTY_STATE)).toBe(false);
    expect(isEdited({ ...EMPTY_STATE, filter: "warm" })).toBe(true);
    expect(isEdited(addItem(EMPTY_STATE, text("a")))).toBe(true);
  });

  it("moves, sizes (within limits), stacks and removes texts and stickers", () => {
    let state = addItem(addItem(EMPTY_STATE, text("a")), text("b"));
    state = updateItem(state, "a", { x: 0.2, scale: 99 });
    expect(state.items.find((i) => i.id === "a")).toMatchObject({ x: 0.2, scale: 5 });
    expect(toFront(state, "a").items.map((i) => i.id)).toEqual(["b", "a"]);
    expect(removeItem(state, "a").items.map((i) => i.id)).toEqual(["b"]);
  });

  it("deletes an item dropped on the bin at the bottom middle", () => {
    expect(overTrash(0.5, 0.92)).toBe(true);
    expect(overTrash(0.1, 0.92)).toBe(false);
    expect(overTrash(0.5, 0.5)).toBe(false);
  });

  it("erases a whole line the eraser touches, and keeps the rest", () => {
    let state = addStroke(EMPTY_STATE, { id: "1", tool: "pen", color: "#fff", size: 0.01, points: [0.1, 0.1, 0.2, 0.1] });
    state = addStroke(state, { id: "2", tool: "pen", color: "#fff", size: 0.01, points: [0.8, 0.8, 0.9, 0.8] });
    expect(eraseAt(state, 0.15, 0.1, 0.02).strokes.map((s) => s.id)).toEqual(["2"]);
    expect(eraseAt(state, 0.5, 0.5, 0.02)).toBe(state);
  });

  it("keeps up to 40 undo steps", () => {
    let history: (typeof EMPTY_STATE)[] = [];
    for (let i = 0; i < 50; i++) history = pushHistory(history, { ...EMPTY_STATE, filter: String(i) });
    expect(history).toHaveLength(40);
    expect(history[39]!.filter).toBe("49");
  });

  it("wraps text at spaces, and inside a word only when it must", () => {
    const measure = (value: string) => value.length * 10;
    expect(wrapLines("hello there friend", measure, 120)).toEqual(["hello there", "friend"]);
    expect(wrapLines("abcdefghijklmno", measure, 50)).toEqual(["abcde", "fghij", "klmno"]);
    expect(wrapLines("one\ntwo", measure, 500)).toEqual(["one", "two"]);
  });

  it("fits the photo whole inside the 9:16 story and keeps it sharp", () => {
    expect(photoRect(1080, 1920)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    const wide = photoRect(4000, 3000);
    expect(wide.width).toBe(1);
    expect(wide.y).toBeCloseTo(0.289, 3);
    expect(outputSize(4000, 3000)).toEqual({ width: 2160, height: 3840 });
    expect(outputSize(600, 800)).toEqual({ width: 1080, height: 1920 });
  });

  it("zooms and moves the photo in the frame, or fills the frame with it", () => {
    // The whole photo is where photoRect puts it.
    expect(cropRect(4000, 3000, NO_CROP)).toEqual(photoRect(4000, 3000));
    // Zoomed in, it moves only until its left edge reaches the frame's left edge.
    const zoomed = cropRect(4000, 3000, { zoom: 2, x: 99, y: 0 });
    expect(zoomed.width).toBeCloseTo(2, 5);
    expect(zoomed.x).toBeCloseTo(0, 5);
    // Filling the frame: the photo covers every edge.
    const filled = cropRect(4000, 3000, { zoom: coverZoom(4000, 3000), x: 0, y: 0 });
    expect(filled.width).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(filled.height).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(isEdited({ ...EMPTY_STATE, crop: { zoom: 1.5, x: 0, y: 0 } })).toBe(true);
    // A zoomed photo is saved at the sharpness it is shown at, and never below 1080 wide.
    expect(outputSize(4000, 3000, { zoom: 3, x: 0, y: 0 }).width).toBe(1333);
    expect(outputSize(4000, 3000, { zoom: 6, x: 0, y: 0 }).width).toBe(1080);
  });

  it("shows the same zoomed photo on the phone and in the web picture", () => {
    expect(read("bake.ts")).toContain("cropRect(image.naturalWidth, image.naturalHeight, state.crop)");
    const editor = read("StoryEditor.tsx");
    expect(editor).toContain("const rect = photo ? cropRect(photo.width, photo.height, state.crop)");
    expect(editor).toContain('"Fill the story"');
    expect(editor).toContain("Gesture.Simultaneous(pinch, pan)");
    expect(editor).toContain("<GestureDetector gesture={photoGesture}>");
    expect(editor).toContain("<GestureHandlerRootView");
  });

  it("has ten filters whose saved colours match the CSS preview", () => {
    expect(FILTERS).toHaveLength(10);
    expect(cssFilter([])).toBe("none");
    expect(cssFilter(FILTERS.find((f) => f.id === "mono")!.steps)).toBe("grayscale(1) contrast(1.1)");
    const [r, g, b] = filterColor([0.8, 0.2, 0.4], [{ type: "grayscale", amount: 1 }]);
    expect(r).toBeCloseTo(g, 5);
    expect(g).toBeCloseTo(b, 5);
    expect(filterColor([0.5, 0.5, 0.5], [{ type: "brightness", amount: 2 }])).toEqual([1, 1, 1]);
  });

  it("puts dark text on a light box and light text on a dark one", () => {
    expect(readableOn("#FFD43B")).toBe("#000000");
    expect(readableOn("#3A86FF")).toBe("#FFFFFF");
  });

  it("uploads an untouched photo as picked and only bakes an edited one", () => {
    const editor = read("StoryEditor.tsx");
    // A text story has no photo, so it is always made on the phone.
    expect(editor).toContain("let uri = photo.uri;\n      if (textStory || isEdited(state)) {");
    expect(editor).toContain("uri = made = await bakeStory(");
    expect(read("bake.native.ts")).toContain("captureRef(");
    expect(read("bake.ts")).toContain('canvas.toBlob(resolve, "image/jpeg", 0.92)');
  });

  it("makes a text story: words on a coloured background, no photo", () => {
    const editor = read("StoryEditor.tsx");
    const tray = read("../StoriesTray.tsx");
    const themes = read("themes.ts");
    expect(tray).toContain('["text", "text", "Create with text", "Text", "Words on colour"');
    expect(tray).toContain("setPicked({ ...TEXT_STORY });");
    expect(themes).toContain('export const TEXT_STORY = { uri: "", width: 1080, height: 1920, text: true } as const;');
    expect(editor).toContain("if (textStory) return changeTheme(direction);");
    expect(editor).toContain('accessibilityLabel="Tap to type"');
    expect(editor).toContain('setError("Write something first.");');
    // Baked without a photo: just the background and the words.
    expect(read("bake.ts")).toContain("const image = uri ? await loadImage(uri) : null;");
  });
});
