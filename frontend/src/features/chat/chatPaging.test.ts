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

describe("chat opens on the newest message", () => {
  it("does not ask for older messages until the list has been moved to the bottom", () => {
    // Opening the chat starts the list at the top; that must not count as the person scrolling up.
    expect(chatFeature).toContain("listPositionedRef.current &&\n                !opening &&\n                contentOffset.y < 240 &&");
  });

  it("moves the list to the newest message without animation, so the top of the thread never shows", () => {
    expect(chatFeature).toContain("messagesRef.current?.scrollToEnd({ animated: false });");
    expect(chatFeature).toContain("if (!listPositionedRef.current) {\n                if (messagesReady) positionAtBottom();");
  });

  it("keeps the list hidden behind a loader until it is positioned", () => {
    expect(chatFeature).toContain("{ opacity: listPositioned ? 1 : 0 }");
    expect(chatFeature).toContain("{!listPositioned && (");
    expect(chatFeature).toContain("<ActivityIndicator size=\"large\" color=\"#651637\" />");
  });

  it("shows a small loader at the top while an older page comes in", () => {
    expect(chatFeature).toContain("{loadingOlderMessages && (");
    expect(chatFeature).toContain("<ActivityIndicator size=\"small\" color=\"#651637\" />");
  });

  it("marks the chat ready in the same update as its newest messages, and also when the request fails", () => {
    expect(milaanApp).toContain("messagesReady={!!chatReady[conversationPartner.id]}");
    const loader = milaanApp.slice(
      milaanApp.indexOf("fetchPersistedChatMessages(backendMatchId, { limit: CHAT_PAGE_SIZE })"),
      milaanApp.indexOf("const unsubscribe = subscribePersistedChatMessages("),
    );
    const messagesSet = loader.indexOf("joinNewestPage(list, page, CHAT_PAGE_SIZE)");
    const readySet = loader.indexOf("setChatReady((current) => ({ ...current, [matchId]: true }));");
    expect(messagesSet).toBeGreaterThan(-1);
    expect(readySet).toBeGreaterThan(messagesSet);
    expect(loader).toContain(".catch(() => {");
  });
});
