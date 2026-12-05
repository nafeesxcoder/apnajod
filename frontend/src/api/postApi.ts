import { API_URL } from "./config";

/** Who posted, commented or liked. */
export type PostAuthor = {
  userId: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  /** Selfie approved. */
  verified?: boolean;
  /** Verified and Pro: the Instagram-style blue tick. */
  blueTick?: boolean;
};

export type Post = {
  id: string;
  media_url: string;
  caption: string;
  /** Width / height the post was cropped to: 1, 0.8 (4:5) or 1.91. Older posts: 1. */
  aspect_ratio?: number;
  created_at: string;
  /** Every photo in order; one for a single-photo post. */
  media?: string[];
  author?: PostAuthor;
  likes?: number;
  comments?: number;
  /** Whether you have liked / saved it. */
  liked?: boolean;
  saved?: boolean;
};

export type PostComment = {
  id: string;
  body: string;
  created_at: string;
  author: PostAuthor;
  /** Your own comment, or any comment on your own post. */
  canDelete: boolean;
  /** A reply: the top comment it sits under (null for a comment). */
  parentId?: string | null;
  /** A reply: whom it answers. */
  replyTo?: { userId: string; username: string } | null;
};

export type PostCounts = { likes: number; comments: number; liked: boolean; saved: boolean };

/** A like or comment on one of your posts (Activity). */
export type ActivityItem = {
  /** On your posts: like, comment. Your comment on someone's post: reply. On your stories: story_like, story_answer. Someone's story naming you: mention. */
  kind: "like" | "comment" | "reply" | "story_like" | "story_answer" | "mention";
  at: string;
  body: string | null;
  /** The post it is about, or null when it is about a story. */
  post: { id: string; mediaUrl: string } | null;
  /** The story it is about (gone after 24 hours), or null. */
  story: { id: string; mediaUrl: string } | null;
  actor: PostAuthor;
  /** Arrived since you last opened Activity. */
  isNew: boolean;
};

/** The link that opens a post in the app. */
export const postLink = (postId: string) => `https://apnajoda.com/app/?post=${encodeURIComponent(postId)}`;

async function authFetch(
  path: string,
  accessToken: string,
  options: RequestInit = {},
) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

export const postApi = {
  /**
   * The photo must already be uploaded; pass the URL the upload returned.
   * aspectRatio is the shape it was cropped to (1, 0.8 or 1.91).
   */
  async create(accessToken: string, mediaUrl: string, caption: string, aspectRatio = 1, mediaUrls: string[] = []) {
    return authFetch("/posts", accessToken, {
      method: "POST",
      // mediaUrls: every photo of a swipeable post (up to 5), first included.
      body: JSON.stringify({ mediaUrl, caption, aspectRatio, mediaUrls }),
    });
  },

  async mine(accessToken: string): Promise<Post[]> {
    const data = await authFetch("/posts", accessToken);
    return (data.posts as Post[]) || [];
  },

  /**
   * Someone else's posts. A private account you have not matched with comes
   * back locked: no posts, just how many there are (as on Instagram).
   */
  async of(accessToken: string, userId: string): Promise<{ posts: Post[]; locked: boolean; count: number }> {
    const data = await authFetch(`/posts/user/${userId}`, accessToken);
    const posts = (data.posts as Post[]) || [];
    return { posts, locked: !!data.locked, count: Number(data.count ?? posts.length) };
  },

  /** Only the words change; the photo stays as posted. */
  async updateCaption(accessToken: string, postId: string, caption: string) {
    return authFetch(`/posts/${postId}`, accessToken, {
      method: "PUT",
      body: JSON.stringify({ caption }),
    });
  },

  async remove(accessToken: string, postId: string) {
    return authFetch(`/posts/${postId}`, accessToken, { method: "DELETE" });
  },

  /** One post - what a shared link opens. */
  async get(accessToken: string, postId: string): Promise<Post> {
    const data = await authFetch(`/posts/${encodeURIComponent(postId)}`, accessToken);
    return data.post as Post;
  },

  async like(accessToken: string, postId: string, on: boolean): Promise<PostCounts> {
    return authFetch(`/posts/${postId}/like`, accessToken, { method: on ? "POST" : "DELETE" });
  },

  async likers(accessToken: string, postId: string): Promise<PostAuthor[]> {
    const data = await authFetch(`/posts/${postId}/likes`, accessToken);
    return (data.users as PostAuthor[]) || [];
  },

  async comments(accessToken: string, postId: string): Promise<PostComment[]> {
    const data = await authFetch(`/posts/${postId}/comments`, accessToken);
    return (data.comments as PostComment[]) || [];
  },

  /** A comment, or with replyTo (a comment's id) a reply to it. */
  async addComment(accessToken: string, postId: string, body: string, replyTo?: string): Promise<PostComment> {
    const data = await authFetch(`/posts/${postId}/comments`, accessToken, {
      method: "POST",
      body: JSON.stringify(replyTo ? { body, replyTo } : { body }),
    });
    return data.comment as PostComment;
  },

  async deleteComment(accessToken: string, postId: string, commentId: string) {
    return authFetch(`/posts/${postId}/comments/${commentId}`, accessToken, { method: "DELETE" });
  },

  async save(accessToken: string, postId: string, on: boolean): Promise<{ saved: boolean }> {
    return authFetch(`/posts/${postId}/save`, accessToken, { method: on ? "POST" : "DELETE" });
  },

  /**
   * The Home feed: public accounts' posts and your matches' posts, newest
   * first. Pass the `next` from the previous page to get the one after it.
   */
  async feed(accessToken: string, before?: string | null): Promise<{ posts: Post[]; next: string | null }> {
    const query = before ? `?before=${encodeURIComponent(before)}` : "";
    const data = await authFetch(`/posts/feed${query}`, accessToken);
    return { posts: (data.posts as Post[]) || [], next: (data.next as string) || null };
  },

  /** Likes and comments on your posts, newest first. */
  async activity(accessToken: string): Promise<{ items: ActivityItem[]; unread: number }> {
    const data = await authFetch("/posts/activity", accessToken);
    return { items: (data.items as ActivityItem[]) || [], unread: Number(data.unread) || 0 };
  },

  /** How many likes and comments are new - added to the bell on Home. */
  async activityUnread(accessToken: string): Promise<number> {
    const data = await authFetch("/posts/activity/unread", accessToken);
    return Number(data.unread) || 0;
  },

  async markActivitySeen(accessToken: string) {
    return authFetch("/posts/activity/seen", accessToken, { method: "POST" });
  },

  /** Your saved posts - only you see these. */
  async saved(accessToken: string): Promise<Post[]> {
    const data = await authFetch("/posts/saved", accessToken);
    return (data.posts as Post[]) || [];
  },

  /** Your deleted posts, kept for 30 days in Recently deleted. */
  async deleted(accessToken: string): Promise<DeletedPost[]> {
    const data = await authFetch("/posts/deleted", accessToken);
    return (data.posts as DeletedPost[]) || [];
  },

  async restore(accessToken: string, postId: string): Promise<void> {
    await authFetch(`/posts/deleted/${postId}/restore`, accessToken, { method: "POST" });
  },
};

export type DeletedPost = {
  id: string;
  media_url: string;
  caption: string;
  created_at: string;
  deleted_at: string;
};
