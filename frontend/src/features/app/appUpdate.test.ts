import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("the update popup", () => {
  it("is shown at the root, and asks the server for this installed version", () => {
    expect(read("../../app/MilaanApp.tsx")).toContain("<AppUpdatePrompt />");
    const prompt = read("AppUpdatePrompt.tsx");
    expect(prompt).toContain("appUpdateApi.check(installedCode())");
    expect(prompt).toContain("Constants.expoConfig?.android");
  });

  it("a required update cannot be dismissed; an optional one remembers 'Later'", () => {
    const prompt = read("AppUpdatePrompt.tsx");
    expect(prompt).toContain("if (!required) void later();");
    expect(prompt).toContain("DISMISSED_KEY");
    expect(prompt).toContain("if (dismissed === String(found.latest)) return;");
  });

  it("asks the server's update endpoint, which needs no sign-in", () => {
    expect(read("../../api/appUpdateApi.ts")).toContain("/app-update?code=");
  });
});

describe("the update popup checks again when the app comes back", () => {
  it("re-checks on return to the front, not only on a cold start", () => {
    const prompt = readFileSync(join(__dirname, "AppUpdatePrompt.tsx"), "utf8");
    expect(prompt).toContain('AppState.addEventListener("change", (state) => {');
    expect(prompt).toContain('if (state === "active") void check();');
    expect(prompt).toContain("sub.remove();");
  });
});

describe("Google Play's in-app updates", () => {
  const prompt = readFileSync(join(__dirname, "AppUpdatePrompt.tsx"), "utf8");
  it("asks Play first, so a release shows with nothing to bump, and falls back to the server", () => {
    expect(prompt).toContain("const info = play ? await play.checkForUpdate().catch(() => null) : null;");
    expect(prompt).toContain('return server ? { ...server, play: false, immediate: false } : null;');
  });
  it("opens Play's own update screen inside the app, else the Play Store page", () => {
    expect(prompt).toContain("await play.startUpdate(update.immediate)");
    expect(prompt).toContain("await Linking.openURL(update.storeUrl)");
  });
  it("does not crash an older build without the native part", () => {
    expect(prompt).toContain('return require("expo-in-app-updates") as PlayUpdates;');
  });
});
