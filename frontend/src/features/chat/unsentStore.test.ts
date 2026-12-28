import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../../storage";

const disk = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => disk.get(key) ?? null,
    setItem: async (key: string, value: string) => void disk.set(key, value),
    removeItem: async (key: string) => void disk.delete(key),
  },
}));
const { loadUnsent, saveUnsent, unsentOf, withUnsent } = await import("./unsentStore");

const msg = (id: string, more: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  type: "text",
  text: id,
  createdAt: Date.now(),
  status: "sent",
  ...more,
});

describe("messages not sent yet, over a restart", () => {
  beforeEach(() => disk.clear());

  it("only they are kept, for that member only, and they wait to go again", async () => {
    const threads = { riya: [msg("sent"), msg("late", { sendState: "sending" })], neha: [msg("other")] };
    await saveUnsent("me", JSON.stringify(unsentOf(threads)));
    const back = await loadUnsent("me");
    expect(Object.keys(back)).toEqual(["riya"]);
    expect(back.riya!.map((m) => [m.id, m.sendState])).toEqual([["late", "waiting"]]);
    expect(await loadUnsent("someone-else")).toEqual({});
  });

  it("nothing stays on the phone once all are sent", async () => {
    await saveUnsent("me", JSON.stringify({ riya: [msg("late", { sendState: "waiting" })] }));
    await saveUnsent("me", JSON.stringify(unsentOf({ riya: [msg("late")] })));
    expect(disk.size).toBe(0);
  });

  it("does not turn a message that did arrive back into a waiting one", () => {
    const merged = withUnsent({ riya: [msg("a")] }, { riya: [msg("a", { sendState: "waiting" }), msg("b", { sendState: "waiting" })] });
    expect(merged.riya!.map((m) => [m.id, m.sendState])).toEqual([["a", undefined], ["b", "waiting"]]);
  });

  it("a damaged file is simply nothing", async () => {
    disk.set("apnajoda-unsent-messages:me", "{oops");
    expect(await loadUnsent("me")).toEqual({});
  });
});
