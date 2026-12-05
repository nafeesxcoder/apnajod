import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { WEB_WORKER_SCOPE, WEB_WORKER_URL } from "./webWorker";

const root = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

describe("the app's service worker lives under /app, so it never takes over the website", () => {
  it("is registered at /app/sw.js with the /app scope, from both places that register it", () => {
    expect(WEB_WORKER_URL).toBe("/app/sw.js");
    expect(WEB_WORKER_SCOPE).toBe("/app/");
    expect(read("src/app/MilaanApp.tsx")).toContain("register(WEB_WORKER_URL, { scope: WEB_WORKER_SCOPE })");
    expect(read("src/features/profile/screens/SettingsScreen.tsx")).toContain("register(WEB_WORKER_URL, { scope: WEB_WORKER_SCOPE })");
    expect(read("src/app/MilaanApp.tsx")).not.toContain('register("/sw.js")');
  });

  it("a tapped notification opens the app under its scope, and only an app window is focused", () => {
    const sw = read("public/sw.js");
    expect(sw).toContain("const base = self.registration.scope;");
    expect(sw).toContain("`${base}?chat=${encodeURIComponent(conversationId)}`");
    expect(sw).toContain("client.url.startsWith(base)");
    expect(sw).not.toContain('"/?');
    expect(sw).not.toContain("/favicon.ico");
  });
});

describe("invite links point at the app under /app", () => {
  it("builds them from the site origin and the /app path", () => {
    const invite = read("src/features/onboarding/inviteHelpers.ts");
    expect(invite).toContain('const APP_PATH = "/app";');
    expect(invite).toContain("`${origin}${APP_PATH}/`");
    expect(invite).toContain("`${base}?invite=${encodeURIComponent(who.slice(0, 40))}`");
  });
});
