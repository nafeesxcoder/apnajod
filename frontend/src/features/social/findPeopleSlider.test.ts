import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, "../../..", path), "utf8").replace(/\r\n/g, "\n");
const screen = read("src/features/social/screens/FindPeopleScreen.tsx");
const deck = read("src/features/social/components/FindDiscover.tsx");
const app = read("src/app/MilaanApp.tsx");

describe("Find People: a slider of members with Pass and Like, and the plan at work", () => {
  it("shows every member as one big card at a time, swiped back and forth", () => {
    expect(screen).toContain("<SwipeDeck");
    expect(screen).toContain("users={shownUsers}");
    expect(deck).toContain("snapToInterval={cardWidth + gap}");
    expect(screen).not.toContain("Suggested for you");
  });

  it("has Pass and Like on the card, and holding the heart sends a Super Like", () => {
    expect(deck).toContain("label={`Pass on ${user.name}`}");
    expect(deck).toContain("onLongPress={onSuperLike}");
    expect(app).toContain("if (match) openRose(match);");
  });

  it("a free member's like with none left today goes straight to the plans", () => {
    expect(screen).toContain("if (outOfLikes(plan)) {\n                              toPlans();");
    expect(app).toContain("if (isOutOfLikes(error)) {\n        sendToPlans();");
    expect(read("src/api/matchApi.ts")).toContain("return (error as { status?: number } | null)?.status === 402;");
  });

  it("shows likes left above the card; Boost lives only on the Premium screen", () => {
    expect(screen).toContain("left today`");
    expect(screen).not.toContain("startBoost");
  });

  it("hidden likers and the age filter lead to the plans too", () => {
    expect(read("src/features/discovery/screens/LikesScreen.tsx")).toContain('row.like!.locked ? navigate("premium")');
    expect(read("src/features/discovery/screens/DiscoveryCenterScreen.tsx")).toContain("The age filter works with Plus.");
    expect(read("src/features/premium/screens/PremiumScreen.tsx")).toContain('{ text: "5 likes per day", ok: true },');
  });
});
