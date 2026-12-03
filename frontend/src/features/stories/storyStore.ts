import { useSyncExternalStore } from "react";

import { storyApi, type StoryPerson } from "../../api/storyApi";
import { liveStories, loadSeen } from "./storySeen";

/**
 * The stories everyone can see right now, shared by the row on Home, the
 * rings round people's photos (posts, profiles, chat) and the one story
 * viewer that plays them. Kept in memory only.
 */
type State = { people: StoryPerson[]; seen: Set<string>; viewing: number | null };

let state: State = { people: [], seen: new Set(), viewing: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const storyStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** "Add to your story" asked for from elsewhere (the + on Home): the stories row opens its chooser. */
const chooserListeners = new Set<() => void>();
export function openStoryChooser() {
  chooserListeners.forEach((listener) => listener());
}
export function onStoryChooser(listener: () => void): () => void {
  chooserListeners.add(listener);
  return () => {
    chooserListeners.delete(listener);
  };
}

/**
 * A photo to open in the story editor (Your activity → Share again). Kept until
 * the Home tray mounts and takes it, so it works when the user comes from elsewhere.
 */
export type SharePhoto = {
  uri: string;
  width: number;
  height: number;
  /** Add to your story on a mention: the story it came from, and the person who was mentioned in it. */
  mention?: { storyId: string; userId: string; username: string };
};
let pendingSharePhoto: SharePhoto | null = null;
const sharePhotoListeners = new Set<(photo: SharePhoto) => void>();
export function openStoryEditorWith(photo: SharePhoto) {
  pendingSharePhoto = photo;
  sharePhotoListeners.forEach((listener) => listener(photo));
}
export function takeSharePhoto(): SharePhoto | null {
  const photo = pendingSharePhoto;
  pendingSharePhoto = null;
  return photo;
}
export function onStoryEditorWith(listener: (photo: SharePhoto) => void): () => void {
  sharePhotoListeners.add(listener);
  return () => {
    sharePhotoListeners.delete(listener);
  };
}

export function useStories(): State {
  return useSyncExternalStore(storyStore.subscribe, storyStore.get, storyStore.get);
}

let loading: Promise<void> | null = null;

/** Fetches who has a story up (and which you have seen). */
export function loadStories(accessToken: string): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const [tray, seen] = await Promise.all([storyApi.tray(accessToken), loadSeen()]);
      set({
        seen,
        people: tray
          .map((person) => ({ ...person, stories: liveStories(person.stories) }))
          .filter((person) => person.stories.length > 0),
      });
    } catch {
      // Keep what we had; the row and rings simply stay as they were.
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** "new" - a story you have not watched; "seen" - all watched; "none" - no story up. */
export type StoryStatus = "new" | "seen" | "none";

export function statusOf(people: StoryPerson[], seen: Set<string>, userId: string | null | undefined): StoryStatus {
  const person = userId ? people.find((p) => p.user.userId === userId) : undefined;
  if (!person || !person.stories.length) return "none";
  return person.stories.some((story) => !seen.has(story.id)) ? "new" : "seen";
}

/** They have a Close friends story you have not watched: the ring is green. */
export function closeUnseen(people: StoryPerson[], seen: Set<string>, userId: string | null | undefined): boolean {
  const person = userId ? people.find((p) => p.user.userId === userId) : undefined;
  return !!person?.stories.some((story) => story.closeFriends && !seen.has(story.id));
}

export function useCloseUnseen(userId: string | null | undefined): boolean {
  const { people, seen } = useStories();
  return closeUnseen(people, seen, userId);
}

export function useStoryStatus(userId: string | null | undefined): StoryStatus {
  const { people, seen } = useStories();
  return statusOf(people, seen, userId);
}

/** Plays this person's stories (if they have any up). */
export function openStoriesOf(userId: string): boolean {
  const index = state.people.findIndex((p) => p.user.userId === userId);
  if (index < 0) return false;
  set({ viewing: index });
  return true;
}

/** Plays your own stories (if you have any up). */
export function openMyStories(): boolean {
  const index = state.people.findIndex((p) => p.mine);
  if (index < 0) return false;
  set({ viewing: index });
  return true;
}

/** The heart on a story, filled or not, right away. */
export function setStoryLiked(storyId: string, liked: boolean) {
  set({
    people: state.people.map((person) =>
      person.stories.some((story) => story.id === storyId)
        ? { ...person, stories: person.stories.map((story) => (story.id === storyId ? { ...story, liked } : story)) }
        : person,
    ),
  });
}

export function openStoriesAt(index: number) {
  set({ viewing: index });
}

export function closeStories() {
  set({ viewing: null });
}

export function noteSeen(storyId: string) {
  if (state.seen.has(storyId)) return;
  set({ seen: new Set(state.seen).add(storyId) });
}

export function dropStory(storyId: string) {
  set({
    people: state.people
      .map((person) => ({ ...person, stories: person.stories.filter((story) => story.id !== storyId) }))
      .filter((person) => person.stories.length > 0),
  });
}

/**
 * A tapped story notification on the website opens the app at
 * /?story=<userId>: read that once and take it off the address.
 */
export function takeStoryParam(): string | null {
  if (typeof window === "undefined" || !window.location?.search) return null;
  try {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("story");
    if (!id) return null;
    url.searchParams.delete("story");
    window.history.replaceState(window.history.state, "", url.toString());
    return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}
