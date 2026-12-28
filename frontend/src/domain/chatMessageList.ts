/**
 * The list of messages in one chat: how news from the server, messages still on their way,
 * and what is kept on the phone come together. No React here, so it can be tested alone.
 */
import type { ChatMessage } from "../storage";

const STATUS_RANK: Record<string, number> = { sent: 0, delivered: 1, read: 2 };

/** A tick only moves forward (sent, delivered, read), whichever news arrives last. */
export function furthestStatus(
  local: ChatMessage["status"] | undefined,
  server: ChatMessage["status"],
): ChatMessage["status"] {
  if (!local) return server;
  return (STATUS_RANK[local] ?? 0) >= (STATUS_RANK[server] ?? 0) ? local : server;
}

/** On its way: it will get the server's time when it lands, so until then it is the newest. */
const onItsWay = (message: ChatMessage) =>
  message.sendState === "sending" || message.sendState === "waiting";

function inOrder(a: ChatMessage, b: ChatMessage) {
  return Number(onItsWay(a)) - Number(onItsWay(b)) || a.createdAt - b.createdAt;
}

/**
 * Adds and updates messages by id. A message that did not change stays the same object, and a
 * list that did not change stays the same list, so nothing on screen is drawn again for it.
 */
export function mergeChatMessageList(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  let changed = false;
  for (const next of incoming) {
    const old = byId.get(next.id);
    const status = furthestStatus(old?.status, next.status);
    const merged = status === next.status ? next : { ...next, status };
    if (old && (old === merged || JSON.stringify(old) === JSON.stringify(merged))) continue;
    byId.set(next.id, merged);
    changed = true;
  }
  return changed ? [...byId.values()].sort(inOrder) : current;
}

/**
 * The newest page, joined to what the phone had. When more came in meanwhile than one page
 * holds, the older saved messages would sit above a hole nobody could scroll into; they are
 * dropped and come back page by page. Messages not sent yet always stay.
 */
export function joinNewestPage(current: ChatMessage[], page: ChatMessage[], pageSize: number) {
  const first = page[0];
  if (!first || page.length < pageSize || current.some((message) => message.id === first.id))
    return mergeChatMessageList(current, page);
  return mergeChatMessageList(
    current.filter((message) => message.sendState || message.createdAt >= first.createdAt),
    page,
  );
}

/** Your own message, in the chat the moment you send it (or try again). */
export function addPendingMessage(current: ChatMessage[], message: ChatMessage) {
  return [
    ...current.filter((item) => item.id !== message.id),
    { ...message, mine: true, sendState: "sending" as const },
  ].sort(inOrder);
}

/** Only for a message still waiting: if it reached the server after all, that stands. */
export function setSendState(
  current: ChatMessage[],
  id: string,
  sendState: NonNullable<ChatMessage["sendState"]>,
) {
  return current.map((message) =>
    message.id === id && message.sendState ? { ...message, sendState } : message,
  );
}

const KEPT_PER_CHAT = 60;

/** What is written to the phone: the end of each chat. The rest is fetched on scrolling up. */
export function chatsToSave(chats: Record<string, ChatMessage[]>) {
  return Object.fromEntries(
    Object.entries(chats).map(([id, list]) => [
      id,
      list.length > KEPT_PER_CHAT
        ? list.filter((message, i) => message.sendState || i >= list.length - KEPT_PER_CHAT)
        : list,
    ]),
  );
}

/**
 * The app was closed while a message was on its way. It goes again by itself; one from days ago
 * waits for the person, who may no longer mean it.
 */
export function restoreUnsent(message: ChatMessage, now = Date.now()): ChatMessage {
  if (!onItsWay(message)) return message;
  return {
    ...message,
    sendState: now - message.createdAt < 24 * 60 * 60 * 1000 ? "waiting" : "failed",
  };
}
