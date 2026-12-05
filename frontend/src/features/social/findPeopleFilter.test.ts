import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const screen = readFileSync(join(__dirname, "screens", "FindPeopleScreen.tsx"), "utf8").replace(/\r\n/g, "\n");
const api = readFileSync(join(__dirname, "..", "..", "api", "profileApi.ts"), "utf8");
const app = readFileSync(join(__dirname, "..", "..", "app", "MilaanApp.tsx"), "utf8");

describe("Find People: no filter chips; the deck comes from the server with boosted members first", () => {
  it("has no All / Active now / New chips any more", () => {
    expect(screen).not.toContain("FILTERS");
    expect(screen).not.toContain("onLoadFiltered");
  });

  it("asks the server for the deck with boosted members first, and refreshes it while open", () => {
    expect(api).toContain("&boost=first");
    expect(app).toContain(".discoverMatches(accessToken, 50, \"all\", true)");
    expect(app).toContain("const timer = setInterval(load, 30_000);");
  });

  it("says who is boosted above the card, or that the picks are for you", () => {
    expect(screen).toContain("sabse pehle dikh rahe hain");
    expect(screen).toContain("Aapke liye chune gaye log");
  });
});
