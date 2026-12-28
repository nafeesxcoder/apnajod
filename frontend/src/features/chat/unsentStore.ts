/**
 * Your messages the server does not have yet, kept on the phone so that closing the app does
 * not lose them. Nothing else of a chat is kept here, and a message leaves when it is sent.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { mergeChatMessageList, restoreUnsent } from "../../domain/chatMessageList";
import type { ChatMessage } from "../../storage";

type Threads = Record<string, ChatMessage[]>;

const keyFor = (memberId: string) => `apnajoda-unsent-messages:${memberId}`;

export function unsentOf(threads: Threads): Threads {
  const out: Threads = {};
  for (const [id, list] of Object.entries(threads)) {
    const unsent = list.filter((message) => message.sendState);
    if (unsent.length) out[id] = unsent;
  }
  return out;
}

export async function loadUnsent(memberId: string): Promise<Threads> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(keyFor(memberId))) || "{}") as Threads;
    return Object.fromEntries(
      Object.entries(saved).map(([id, list]) => [id, list.map((message) => restoreUnsent(message))]),
    );
  } catch {
    return {};
  }
}

/** What was waiting, put back into its chats. One the server already has stays as it is. */
export function withUnsent(threads: Threads, unsent: Threads): Threads {
  const out = { ...threads };
  for (const [id, list] of Object.entries(unsent)) {
    const known = new Set((out[id] ?? []).map((message) => message.id));
    out[id] = mergeChatMessageList(out[id] ?? [], list.filter((message) => !known.has(message.id)));
  }
  return out;
}

/** `json` is what unsentOf gave, as text; "{}" is nothing waiting. */
export async function saveUnsent(memberId: string, json: string) {
  if (json === "{}") await AsyncStorage.removeItem(keyFor(memberId));
  else await AsyncStorage.setItem(keyFor(memberId), json);
}
