/** Newest first, by the time each one happened (an ISO time). */
export function newestFirst<T extends { at: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * Who saw your story, in Instagram's order: the people who liked it come
 * first, then everyone else, and each group is newest first.
 */
export function orderViewers<T extends { at: string; liked: boolean }>(views: T[]): T[] {
  return [...views].sort((a, b) => Number(b.liked) - Number(a.liked) || Date.parse(b.at) - Date.parse(a.at));
}
