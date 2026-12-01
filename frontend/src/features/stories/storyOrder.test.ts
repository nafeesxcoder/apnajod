import { describe, expect, it } from "vitest";

import { newestFirst, orderViewers } from "./storyOrder";

describe("the order of who saw and liked a story", () => {
  it("puts the people who liked first, then everyone else, each newest first", () => {
    const views = [
      { id: "a", at: "2026-12-01T10:00:00Z", liked: false },
      { id: "b", at: "2026-12-01T09:00:00Z", liked: true },
      { id: "c", at: "2026-12-01T11:00:00Z", liked: false },
      { id: "d", at: "2026-12-01T08:00:00Z", liked: true },
    ];
    expect(orderViewers(views).map((v) => v.id)).toEqual(["b", "d", "c", "a"]);
  });

  it("does not reorder the list it was given", () => {
    const views = [
      { id: "a", at: "2026-12-01T10:00:00Z", liked: false },
      { id: "b", at: "2026-12-01T12:00:00Z", liked: true },
    ];
    orderViewers(views);
    expect(views.map((v) => v.id)).toEqual(["a", "b"]);
  });

  it("lists likes newest first", () => {
    const likes = [
      { id: "x", at: "2026-12-01T08:00:00Z" },
      { id: "y", at: "2026-12-01T12:00:00Z" },
      { id: "z", at: "2026-12-01T10:00:00Z" },
    ];
    expect(newestFirst(likes).map((l) => l.id)).toEqual(["y", "z", "x"]);
  });
});
