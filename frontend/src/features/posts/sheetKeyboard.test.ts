import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("a sheet with the keyboard up stays on screen", () => {
  it("measures the keyboard and keeps the sheet above it, so its search box is not pushed off the top", () => {
    const sheets = read("PostSheets.tsx");
    expect(sheets).toContain('import { useKeyboardHeight } from "../../layout/useKeyboardHeight";');
    expect(sheets).toContain("const cap = Math.max(0, height - keyboard - 16);");
    expect(sheets).toContain("height: tall ? (centred ? Math.min(height - 48, 720, cap) : Math.min(height * 0.82, cap)) : undefined,");
    expect(sheets).toContain("maxHeight: centred ? Math.min(height - 48, cap) : Math.min(height * 0.9, cap),");
  });

  it("the keyboard height comes from the keyboard's own events, and not on the web", () => {
    const hook = read("../../layout/useKeyboardHeight.ts");
    expect(hook).toContain('Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow"');
    expect(hook).toContain("setHeight(event.endCoordinates.height)");
    expect(hook).toContain('if (Platform.OS === "web") return;');
  });
});
