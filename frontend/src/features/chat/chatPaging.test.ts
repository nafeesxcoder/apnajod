import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, path), "utf8").replace(/\r\n/g, "\n");
const chatFeature = read("ChatFeature.tsx");
const milaanApp = read("../../app/MilaanApp.tsx");
const chatApi = read("../../api/chatApi.ts");

describe("chat paging: the API asks for one page at a time", () => {
  it("sends limit and a before cursor, and still sends no query when no page is asked for", () => {
    expect(chatApi).toContain("export const CHAT_PAGE_SIZE = 30");
    expect(chatApi).toContain("page?: { limit: number; before?: number }");
    expect(chatApi).toContain("`?limit=${page.limit}");
    expect(chatApi).toContain("&before=${page.before}");
  });
});

describe("chat paging: the chat opens on the newest page", () => {
  it("fetches only the newest page when a chat opens, not the whole thread", () => {
    expect(milaanApp).toContain("fetchPersistedChatMessages(backendMatchId, { limit: CHAT_PAGE_SIZE })");
  });

  it("remembers whether a full page came back, so an older page is only asked for when there may be one", () => {
    expect(milaanApp).toContain("messages.length >= CHAT_PAGE_SIZE");
    expect(milaanApp).toContain("hasOlderMessages={!!chatHasOlder[conversationPartner.id]}");
  });
});

describe("chat paging: loading older messages", () => {
  const loader = milaanApp.slice(
    milaanApp.indexOf("const loadOlderChatMessages = () =>"),
    milaanApp.indexOf("const subscribePersistedChatMessages"),
  );

  it("asks for the page before the oldest message we have", () => {
    expect(loader).toContain("const oldest = (chatMessages[matchId] ?? [])[0];");
    expect(loader).toContain("before: oldest.createdAt");
  });

  it("sends one page at a time per chat, and never without a signed-in user or a known older page", () => {
    expect(loader).toContain("chatLoadingOlderRef.current.has(matchId)");
    expect(loader).toContain("!chatHasOlder[matchId]");
    expect(loader).toContain("!accessToken");
  });

  it("merges the older page in by id and frees the guard when the request ends, even on failure", () => {
    expect(loader).toContain("mergeChatMessageList(current[matchId] ?? [], page)");
    expect(loader).toContain(".catch(() => undefined)");
    expect(loader).toContain("chatLoadingOlderRef.current.delete(matchId)");
  });
});

describe("chat paging: scrolling up in the chat", () => {
  it("asks for older messages when the person scrolls near the top, not while one is loading", () => {
    expect(chatFeature).toContain("contentOffset.y < 240 &&");
    expect(chatFeature).toContain("hasOlderMessages &&");
    expect(chatFeature).toContain("!loadingOlderMessages &&");
    expect(chatFeature).toContain("onLoadOlderMessages();");
  });

  it("keeps the messages in view when an older page lands above them", () => {
    // Without this the list keeps its offset and the page pushes the messages the person was reading out of view.
    expect(chatFeature).toContain("y: scrollOffsetRef.current + height - anchor.height");
    expect(chatFeature).toContain("messages[0]?.id !== anchor.firstId");
  });

  it("forgets the anchor if the page never lands, so later growth is not read as a page", () => {
    expect(chatFeature).toContain("olderAnchorRef.current = null;\n                }, 4000);");
  });
});
