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

  it("a required update cannot be dismissed; 'Later' lasts only for this run of the app", () => {
    const prompt = read("AppUpdatePrompt.tsx");
    expect(prompt).toContain("if (!required) later();");
    expect(prompt).toContain('if (found.update === "optional" && found.latest === laterForThisRun) return;');
    expect(prompt).toContain("laterForThisRun = update.latest;");
  });

  it("'Later' is not saved, so the popup comes back on the next open until the update is installed", () => {
    const prompt = read("AppUpdatePrompt.tsx");
    expect(prompt).not.toContain("AsyncStorage");
    expect(prompt).not.toContain("DISMISSED_KEY");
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

describe("the update popup looks like an app update and says what is new", () => {
  const prompt = readFileSync(join(__dirname, "AppUpdatePrompt.tsx"), "utf8").replace(/\r\n/g, "\n");
  it("shows the app's mark with a download badge, using the asset the launch screen already shows", () => {
    expect(prompt).toContain('require("../../../assets/apnajoda-mark.png")');
    expect(prompt).toContain('style={{ width: 80, height: 80 }} resizeMode="contain"');
    expect(prompt).toContain('{required ? "Update required" : "Update Apnajoda"}');
  });
  it("lists What's new from the server, with a built-in list when it sends none", () => {
    expect(prompt).toContain("const notes = update.notes?.length ? update.notes : DEFAULT_NOTES;");
    expect(prompt).toContain("notes: server?.notes ?? [],");
    expect(read("../../api/appUpdateApi.ts")).toContain("notes: readNotes(data.notes)");
  });
});
