import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(__dirname, "ChatFeature.tsx"), "utf8").replace(/\r\n/g, "\n");

describe("the bar above a long-pressed message", () => {
  const bar = source.slice(source.indexOf("const renderSelectionBar = () => {"), source.indexOf("const selectMessage = (message: ChatMessage) => {"));

  it("has an Edit button, as in WhatsApp, that opens the edit sheet", () => {
    expect(bar).toContain('accessibilityLabel="Edit"');
    expect(bar).toContain("setEditTarget(selectedMessage);");
    expect(bar).toContain('name="pencil-outline"');
  });

  it("shows Edit only on your own text messages, like the message menu", () => {
    expect(bar).toContain("selectedMessage.mine !== false &&");
    expect(bar).toContain('selectedMessage.type === "text" &&');
    expect(bar).toContain('!selectedMessage.text?.startsWith("🎮")');
  });
});

describe("long-pressing a message while typing", () => {
  it("keeps the keyboard open: the reaction bar is drawn in the chat, not in a Modal", () => {
    // A Modal takes the window's focus, and on Android that closed the keyboard on every long press.
    const start = source.indexOf("{!!quickReactFor &&");
    const overlay = source.slice(start, source.indexOf("{deleteMenuOpen && !!selectedMessage && (", start));
    expect(overlay).toContain('<View style={quickReactLayer} pointerEvents="box-none">');
    expect(overlay).not.toContain("<Modal");
    expect(source).toContain("useBackToClose(!!quickReactFor, closeQuickReact);");
    expect(source).toContain("const quickReactLayer = { ...StyleSheet.absoluteFillObject, zIndex: 60, elevation: 60 };");
  });
});
