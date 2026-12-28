import { Platform } from "react-native";
import { authApi } from "./authApi";
import { API_URL } from "./config";

/** The type to send with a file: the picker's type if it gave one, else from the name. */
const TYPES_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
};

export function mimeTypeFor(fileName: string, picked?: string | null): string {
  if (picked && picked !== "application/octet-stream") return picked;
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return TYPES_BY_EXTENSION[extension] ?? "application/octet-stream";
}
import type { ChatMessage, CoupleChatSettings, DatePlanStatus } from "../storage";

export type PersistenceResult<T = unknown> = {
  saved: boolean;
  reason: "backend" | "preview_id" | "demo" | "error";
  data?: T;
  error?: string;
  /** No connection, or the server is busy: the same request can work a moment later. */
  temporary?: boolean;
};

const REQUEST_TIMEOUT_MS = 20_000;

/** How far the server's clock is ahead of this phone's; null until it has answered once. */
let serverAheadMs: number | null = null;

/** A moment on this phone's clock, by the server's clock. */
export function serverTimeAt(phoneMs: number): number | null {
  return serverAheadMs === null ? null : phoneMs + serverAheadMs;
}

// A phone back from the background can hold a token that has just run out. It is renewed once
// and used in place of the old one until the app has taken over the new one.
let renewed = { from: "", to: "" };

/** Never throws. `status` is 0 when there was no answer, or none that could be read. */
async function request(path: string, accessToken: string, options: RequestInit = {}) {
  const send = async (token: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_URL}${path}`, {
        ...options,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      });
      const body = await response.json().catch(() => null);
      // A page from a proxy in place of our answer counts as no answer.
      if (!body && response.ok) return { ok: false, status: 0, body: {} as any };
      if (typeof body?.now === "number") serverAheadMs = body.now - Date.now();
      return { ok: response.ok, status: response.status, body: (body ?? {}) as any };
    } catch {
      return { ok: false, status: 0, body: {} as any };
    } finally {
      clearTimeout(timer);
    }
  };
  const token = accessToken === renewed.from ? renewed.to : accessToken;
  const answer = await send(token);
  if (answer.status !== 401) return answer;
  const fresh = await authApi.refreshSavedSession().catch(() => null);
  if (!fresh) return answer;
  renewed = { from: accessToken, to: fresh.accessToken };
  return send(fresh.accessToken);
}

async function authFetch(path: string, accessToken: string, options: RequestInit = {}): Promise<PersistenceResult> {
  const { ok, status, body } = await request(path, accessToken, options);
  if (ok) return { saved: !!body.saved, reason: body.reason || "backend", data: body.data };
  return {
    saved: false,
    reason: "error",
    error: body.error || (status ? "Request failed" : "No connection. Please check your internet."),
    temporary: !status || status === 401 || status === 429 || status >= 500,
  };
}

/** For reading: a failed request is an error, never "there is nothing". */
async function authRead(path: string, accessToken: string, options?: RequestInit) {
  const result = await authFetch(path, accessToken, options);
  if (result.reason === "error") throw new Error(result.error);
  return result;
}

export type ConversationSummary = {
  /** The other person's id, which is how every chat route addresses a thread. */
  conversationId: string;
  user: {
    userId: string;
    username: string;
    name: string;
    avatarUrl: string | null;
    isPrivate: boolean;
  };
  lastMessage: ChatMessage | null;
  lastAt: number;
  unread: number;
  /** Days in a row both people wrote. Shown from 2 days. */
  streak?: ChatStreak;
  /** From your chat settings: pinned to the top. */
  pinned?: boolean;
  /** In Archived until a new message arrives. */
  archived?: boolean;
  /** Notifications off for now. */
  muted?: boolean;
};

/** 🔥 - `atRisk` means it is alive from yesterday but neither has finished today. */
export type ChatStreak = { count: number; atRisk: boolean; show: boolean };

// How many messages the chat screen asks for at a time: the newest on open,
// then older ones as the person scrolls up.
export const CHAT_PAGE_SIZE = 30;

export const chatApi = {
  /**
   * Every thread the member has, most recent first.
   *
   * This route answers { ok, conversations } rather than the { data } envelope
   * the message routes use, so it is read directly instead of through
   * authFetch — which would hand back an empty list and an empty Chats tab.
   */
  async fetchConversations(accessToken: string): Promise<ConversationSummary[]> {
    const { ok, body } = await request("/chat/conversations", accessToken);
    if (!ok) throw new Error(body.error || "Could not load your chats.");
    return (body.conversations as ConversationSummary[]) || [];
  },

  // With a page, the server returns up to `limit` messages at or before `before`
  // (ms), oldest first; without one it returns the whole thread.
  async fetchMessages(
    accessToken: string,
    conversationId: string,
    page?: { limit: number; before?: number },
  ): Promise<ChatMessage[]> {
    const query = page
      ? `?limit=${page.limit}${page.before ? `&before=${page.before}` : ""}`
      : "";
    const result = await authRead(`/chat/${conversationId}/messages${query}`, accessToken);
    return (result.data as ChatMessage[]) || [];
  },

  async fetchMessagesSince(
    accessToken: string,
    conversationId: string,
    sinceMs: number,
  ): Promise<ChatMessage[]> {
    const result = await authRead(
      `/chat/${conversationId}/messages?since=${sinceMs}`,
      accessToken,
    );
    return (result.data as ChatMessage[]) || [];
  },

  async sendMessage(
    accessToken: string,
    conversationId: string,
    message: ChatMessage,
  ): Promise<PersistenceResult<ChatMessage>> {
    return authFetch(`/chat/${conversationId}/messages`, accessToken, {
      method: "POST",
      body: JSON.stringify(message),
    }) as Promise<PersistenceResult<ChatMessage>>;
  },

  async sendDateProposal(
    accessToken: string,
    conversationId: string,
    date: NonNullable<ChatMessage["date"]>,
  ): Promise<PersistenceResult<{ id: string; status: string }>> {
    return authFetch(`/chat/${conversationId}/date-proposal`, accessToken, {
      method: "POST",
      body: JSON.stringify(date),
    }) as Promise<PersistenceResult<{ id: string; status: string }>>;
  },

  async setDatePlanStatus(
    accessToken: string,
    proposalId: string | undefined,
    status: DatePlanStatus,
  ): Promise<PersistenceResult<{ id: string; status: string }>> {
    return authFetch(`/chat/date-proposal/status`, accessToken, {
      method: "PUT",
      body: JSON.stringify({ proposalId, status }),
    }) as Promise<PersistenceResult<{ id: string; status: string }>>;
  },

  /** "I'm safe" after an accepted date. */
  async dateCheckIn(accessToken: string, proposalId: string): Promise<PersistenceResult> {
    return authFetch(`/chat/date-proposal/checkin`, accessToken, { method: "POST", body: JSON.stringify({ proposalId }) });
  },

  /** A vote on a poll in the chat (can be changed). */
  async votePoll(accessToken: string, conversationId: string, messageId: string, choice: number): Promise<PersistenceResult> {
    return authFetch(`/chat/${conversationId}/messages/${encodeURIComponent(messageId)}/vote`, accessToken, {
      method: "POST",
      body: JSON.stringify({ choice }),
    });
  },

  async shareLiveLocation(
    accessToken: string,
    conversationId: string,
    location: NonNullable<ChatMessage["location"]>,
    clientActionId: string,
  ): Promise<PersistenceResult<{ ok: boolean }>> {
    return authFetch(`/chat/${conversationId}/location`, accessToken, {
      method: "POST",
      body: JSON.stringify({ location, clientActionId }),
    }) as Promise<PersistenceResult<{ ok: boolean }>>;
  },

  async editMessage(
    accessToken: string,
    conversationId: string,
    messageId: string,
    text: string,
  ): Promise<PersistenceResult<ChatMessage>> {
    return authFetch(`/chat/${conversationId}/messages/${messageId}`, accessToken, {
      method: "PUT",
      body: JSON.stringify({ text }),
    }) as Promise<PersistenceResult<ChatMessage>>;
  },

  async deleteMessage(
    accessToken: string,
    conversationId: string,
    messageId: string,
  ): Promise<PersistenceResult<ChatMessage>> {
    return authFetch(`/chat/${conversationId}/messages/${messageId}`, accessToken, {
      method: "DELETE",
    }) as Promise<PersistenceResult<ChatMessage>>;
  },

  async setMessageState(
    accessToken: string,
    conversationId: string,
    messageId: string,
    input: { starred?: boolean; pinned?: boolean; hidden?: boolean; reaction?: string | null },
  ): Promise<PersistenceResult<{ ok: boolean }>> {
    return authFetch(`/chat/${conversationId}/messages/${messageId}/state`, accessToken, {
      method: "PUT",
      body: JSON.stringify(input),
    }) as Promise<PersistenceResult<{ ok: boolean }>>;
  },

  /** Clear chat: every message goes from your side only. The other person keeps theirs. */
  async clearChat(accessToken: string, conversationId: string): Promise<{ ok: boolean; cleared: number }> {
    return authRead(`/chat/${conversationId}/clear`, accessToken, { method: "POST" }) as unknown as Promise<{ ok: boolean; cleared: number }>;
  },

  /** Which of these members are online, for the chat list's green dots. */
  async presenceFor(accessToken: string, userIds: string[]): Promise<Record<string, boolean>> {
    if (!userIds.length) return {};
    const result = (await authRead(`/chat/presence?ids=${encodeURIComponent(userIds.join(","))}`, accessToken)) as {
      data?: { online?: Record<string, boolean> };
    };
    return result.data?.online ?? {};
  },

  async getPresence(
    accessToken: string,
    conversationId: string,
  ): Promise<{ online: boolean; lastActiveAt: string | null; typing: boolean }> {
    const result = await authRead(`/chat/${conversationId}/presence`, accessToken);
    const data = result.data as
      | { online?: boolean; lastActiveAt?: string | null; typing?: boolean }
      | undefined;
    return {
      online: !!data?.online,
      lastActiveAt: data?.lastActiveAt ?? null,
      typing: !!data?.typing,
    };
  },

  async setTyping(
    accessToken: string,
    conversationId: string,
    typing: boolean,
  ): Promise<void> {
    await authFetch(`/chat/${conversationId}/typing`, accessToken, {
      method: "POST",
      body: JSON.stringify({ typing }),
    });
  },

  /** You took a screenshot of this chat: the other person is told (if their alerts are on). */
  async screenshot(accessToken: string, conversationId: string): Promise<void> {
    await authFetch(`/chat/${conversationId}/screenshot`, accessToken, { method: "POST" });
  },

  /** A live location moves to where the sharer is now. Only the sharer may. */
  async updateLiveLocation(
    accessToken: string,
    conversationId: string,
    messageId: string,
    spot: { latitude: number; longitude: number; accuracy?: number },
  ): Promise<void> {
    await authFetch(`/chat/${conversationId}/location/${messageId}/live`, accessToken, {
      method: "POST",
      body: JSON.stringify(spot),
    });
  },

  /** The sharer stops a live location; it ends on both sides. */
  async stopLiveLocation(accessToken: string, conversationId: string, messageId: string): Promise<void> {
    await authFetch(`/chat/${conversationId}/location/${messageId}/stop`, accessToken, { method: "POST" });
  },

  async getSettings(
    accessToken: string,
    conversationId: string,
  ): Promise<CoupleChatSettings | null> {
    const result = await authRead(`/chat/${conversationId}/settings`, accessToken);
    return (result.data as CoupleChatSettings | null) ?? null;
  },

  async saveSettings(
    accessToken: string,
    conversationId: string,
    settings: CoupleChatSettings,
  ): Promise<PersistenceResult<{ ok: boolean; settings?: CoupleChatSettings }>> {
    return authFetch(`/chat/${conversationId}/settings`, accessToken, {
      method: "PUT",
      body: JSON.stringify(settings),
    }) as Promise<PersistenceResult<{ ok: boolean; settings?: CoupleChatSettings }>>;
  },

  async uploadMedia(
    accessToken: string,
    localUri: string,
    fileName: string,
    signal?: AbortSignal,
    pickedMimeType?: string | null,
  ): Promise<string> {
    const type = mimeTypeFor(fileName, pickedMimeType);
    const formData = new FormData();
    if (Platform.OS === "web") {
      const response = await fetch(localUri, { signal });
      const blob = await response.blob();
      // The server reads the type from the file part: give it the real one.
      formData.append("file", blob.type === type ? blob : new Blob([blob], { type }), fileName);
    } else {
      // The phone reads the file itself and sends it with its real type.
      formData.append("file", { uri: localUri, name: fileName, type } as any);
    }
    const uploadResponse = await fetch(`${API_URL}/chat/upload`, {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    });
    const data = await uploadResponse.json();
    if (!uploadResponse.ok) {
      throw new Error(data.error || "Could not upload the file.");
    }
    return data.url as string;
  },
};
/**
 * Opening lines for an empty chat, built on the server from what the two
 * people share. Empty on any failure - a chat must never break over this.
 */
export async function fetchIcebreakers(
  accessToken: string,
  conversationId: string,
): Promise<string[]> {
  try {
    const response = await fetch(
      `${API_URL}/chat/${encodeURIComponent(conversationId)}/icebreakers`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data?.lines) ? data.lines.filter((line: unknown) => typeof line === "string") : [];
  } catch {
    return [];
  }
}

/** The 🔥 for one open chat. A failed call is simply no streak. */
export async function fetchStreak(
  accessToken: string,
  conversationId: string,
): Promise<ChatStreak | null> {
  try {
    const response = await fetch(
      `${API_URL}/chat/${encodeURIComponent(conversationId)}/streak`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) return null;
    const body = await response.json();
    const data = body?.data;
    return data && typeof data.count === "number" ? (data as ChatStreak) : null;
  } catch {
    return null;
  }
}
