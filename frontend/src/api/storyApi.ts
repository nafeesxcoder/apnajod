import { API_URL } from "./config";

// True in the phone app (React Native sets navigator.product), false on the web.
const onPhone = typeof navigator !== "undefined" && navigator.product === "ReactNative";
import type { StoryMusic } from "./musicApi";

export type StoryItem = {
  id: string;
  mediaUrl: string;
  createdAt: string;
  expiresAt: string;
  /** The song clip it plays, if any (at most 30 seconds). */
  music?: StoryMusic | null;
  /** Poll, question and @mention stickers, live on top of the photo. */
  stickers?: StorySticker[];
  /** Someone else's story: you liked it (the heart is filled). */
  liked?: boolean;
  /** Your own story: how many liked it. */
  likeCount?: number;
  /** Shared to Close friends only (green ring and badge). */
  closeFriends?: boolean;
  /** Your own story: how many have seen it. */
  viewCount?: number;
};

type Placed = { id: string; x: number; y: number; scale: number; rotation: number };
export type StorySticker =
  | (Placed & { kind: "poll"; question: string; options: [string, string]; counts?: [number, number]; myVote?: number | null })
  | (Placed & { kind: "question"; prompt: string })
  | (Placed & { kind: "mention"; userId: string; username: string })
  | (Placed & { kind: "music"; style: "card" | "pill" | "lyrics"; lyricFont?: "classic" | "box" | "glow" });

/** For the story's owner: who voted what, and the answers. */
export type StoryResponses = {
  views: { at: string; liked: boolean; user: StoryPerson["user"] }[];
  likes: { at: string; user: StoryPerson["user"] }[];
  votes: { stickerId: string; choice: number; at: string; user: StoryPerson["user"] }[];
  answers: { id: string; stickerId: string; body: string; at: string; user: StoryPerson["user"] }[];
};
export type StoryPerson = {
  user: { userId: string; username: string; name: string; avatarUrl: string | null };
  mine: boolean;
  /** You can reply in chat (you are matched). */
  canReply?: boolean;
  stories: StoryItem[];
};

async function authFetch(path: string, accessToken: string, options: RequestInit = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

/**
 * Stories: a photo for 24 hours. The server deletes the photo and its row
 * when the time is up, with everything on it - likes, votes, answers and
 * who saw it (only the owner sees that list).
 */
export type ArchivedStory = {
  id: string;
  media_url: string;
  created_at: string;
  expires_at: string;
  archived_at: string;
};

export const storyApi = {
  /** The people your story is hidden from. */
  async hidden(accessToken: string): Promise<{ userId: string; username: string; name: string }[]> {
    const data = await authFetch("/stories/hidden", accessToken);
    return (data.people as { userId: string; username: string; name: string }[]) || [];
  },

  async hideFrom(accessToken: string, viewerId: string): Promise<void> {
    await authFetch(`/stories/hidden/${viewerId}`, accessToken, { method: "POST" });
  },

  async unhideFrom(accessToken: string, viewerId: string): Promise<void> {
    await authFetch(`/stories/hidden/${viewerId}`, accessToken, { method: "DELETE" });
  },

  /** Your stories after their 24 hours, kept 30 days. Only you see these. */
  async archived(accessToken: string): Promise<ArchivedStory[]> {
    const data = await authFetch("/stories/archive", accessToken);
    return (data.stories as ArchivedStory[]) || [];
  },

  /** Your deleted stories, kept 30 days in Recently deleted. */
  async deleted(accessToken: string): Promise<ArchivedStory[]> {
    const data = await authFetch("/stories/deleted", accessToken);
    return (data.stories as ArchivedStory[]) || [];
  },

  async restoreDeleted(accessToken: string, storyId: string): Promise<void> {
    await authFetch(`/stories/deleted/${storyId}/restore`, accessToken, { method: "POST" });
  },

  async repostArchived(accessToken: string, storyId: string): Promise<void> {
    await authFetch(`/stories/archive/${storyId}/repost`, accessToken, { method: "POST" });
  },

  async deleteArchived(accessToken: string, storyId: string): Promise<void> {
    await authFetch(`/stories/archive/${storyId}`, accessToken, { method: "DELETE" });
  },

  async tray(accessToken: string): Promise<StoryPerson[]> {
    const data = await authFetch("/stories", accessToken);
    return (data.people as StoryPerson[]) || [];
  },

  /** Uploads the photo as picked - full quality, no resizing. */
  async create(
    accessToken: string,
    uri: string,
    music?: StoryMusic | null,
    stickers: StorySticker[] = [],
    audience: "all" | "close" = "all",
    /** The story this one is added from (Add to your story on a mention): the person mentioned there is told. */
    sharedFromStoryId?: string,
  ): Promise<{ id: string; mediaUrl: string }> {
    const body = new FormData();
    // Close friends: only the people on your list see it.
    if (audience === "close") body.append("audience", "close");
    if (!onPhone) {
      const file = await fetch(uri).then((response) => response.blob());
      body.append("photo", file, "story.jpg");
    } else {
      // The phone reads the file itself and sends it as a JPEG.
      body.append("photo", { uri, name: "story.jpg", type: "image/jpeg" } as any);
    }
    // Only which song, where and how long - no sound file.
    if (music) {
      body.append("musicTrackId", music.trackId);
      body.append("musicStart", String(Math.floor(music.start)));
      body.append("musicLength", String(music.length));
    }
    // Poll, question and @mention stickers: shown live on top of the photo.
    if (stickers.length) body.append("stickers", JSON.stringify(stickers));
    if (sharedFromStoryId) body.append("sharedFromStoryId", sharedFromStoryId);
    const response = await fetch(`${API_URL}/stories`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.story) {
      throw new Error(
        response.status === 413
          ? "That photo is too big for a story."
          : data.error || "Your story could not be shared.",
      );
    }
    return data.story;
  },

  async vote(accessToken: string, storyId: string, stickerId: string, choice: 0 | 1): Promise<{ counts: [number, number]; myVote: number }> {
    return authFetch(`/stories/${storyId}/vote`, accessToken, { method: "POST", body: JSON.stringify({ stickerId, choice }) });
  },

  async answer(accessToken: string, storyId: string, stickerId: string, body: string) {
    return authFetch(`/stories/${storyId}/answer`, accessToken, { method: "POST", body: JSON.stringify({ stickerId, body }) });
  },

  /**
   * Mentions someone in your story that is already up. They are told, as when
   * you share a story with a mention. Null when they were already mentioned.
   */
  async mention(accessToken: string, storyId: string, userId: string): Promise<StorySticker | null> {
    const data = await authFetch(`/stories/${storyId}/mention`, accessToken, { method: "POST", body: JSON.stringify({ userId }) });
    return (data.sticker as StorySticker | null) ?? null;
  },

  /** A story someone mentioned you in: add it to your own story (a copy for 24 hours). */
  async responses(accessToken: string, storyId: string): Promise<StoryResponses> {
    const data = await authFetch(`/stories/${storyId}/responses`, accessToken);
    return { views: data.views || [], likes: data.likes || [], votes: data.votes || [], answers: data.answers || [] };
  },

  /** You watched someone's story: you go on its "Seen by" list. */
  async view(accessToken: string, storyId: string): Promise<void> {
    await authFetch(`/stories/${storyId}/view`, accessToken, { method: "POST" });
  },

  /** The heart on someone's story. It goes with the story after 24 hours. */
  async like(accessToken: string, storyId: string, liked: boolean): Promise<void> {
    await authFetch(`/stories/${storyId}/like`, accessToken, { method: "POST", body: JSON.stringify({ liked }) });
  },

  async remove(accessToken: string, storyId: string) {
    return authFetch(`/stories/${storyId}`, accessToken, { method: "DELETE" });
  },
};
