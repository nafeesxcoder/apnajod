/**
 * How the Home feed is ranked, like Instagram's: for each viewer, every post gets a score
 * from how fresh it is, how it is liked and talked about, how the viewer engages with its
 * author, matches, daily posters, and how often the viewer has already been shown it.
 * Kept free of the database, so it can be tested on its own.
 */
/** A daily poster: this many posts in a week gets their posts a little higher. */
const DAILY_POSTS = 3;
const DAILY_BOOST = 8;
const HOUR_MS = 60 * 60 * 1000;
// `o:<offset>` for the next page; `o:<offset>:<snapshot>` once the feed has started, so the
// later pages rank the same way as the first (what you have been shown since does not move them).
const CURSOR = /^o:(\d{1,6})(?::(\d{13}))?$/;

/**
 * How high a post sits in the Home feed for one viewer, in points (higher first).
 * Like Instagram's feed it is about the viewer: how fresh the post is, how much it is
 * liked and talked about, how much the viewer has engaged with its author lately, whether
 * they are matched, and how often the viewer has already been shown it, so a visit or a
 * refresh brings something new up. The weights are our own starting point.
 */
function feedScore(row, signals, now) {
  const ageHours = Math.max(0, (now - new Date(row.created_at).getTime()) / HOUR_MS);
  const freshness = 40 * Math.exp(-ageHours / 18);
  const engagement = Math.min(
    40,
    6 * Math.log1p(signals.likes.get(row.id) || 0) + 8 * Math.log1p(signals.comments.get(row.id) || 0),
  );
  const affinity = signals.affinity.get(row.user_id) || 0;
  const match = signals.matched.has(row.user_id) ? 15 : 0;
  const own = row.user_id === signals.viewerId ? 5 : 0;
  const daily = signals.dailyAuthors.has(row.user_id) ? DAILY_BOOST : 0;
  const seen = signals.seen.get(row.id);
  let penalty = 0;
  if (seen) {
    penalty = now - seen.last < 24 * HOUR_MS ? Math.min(45, 15 * seen.count) : Math.min(15, 3 * seen.count);
  }
  return freshness + engagement + affinity + match + own + daily - penalty;
}

/** The post order for one viewer: best score first, and never two posts by one author in a row. */
function rankFeed(rows, signals, now = Date.now()) {
  const weekAgo = now - 7 * 24 * HOUR_MS;
  const perWeek = new Map();
  for (const row of rows) {
    if (new Date(row.created_at).getTime() >= weekAgo) {
      perWeek.set(row.user_id, (perWeek.get(row.user_id) || 0) + 1);
    }
  }
  const dailyAuthors = new Set([...perWeek].filter(([, count]) => count >= DAILY_POSTS).map(([id]) => id));
  const scored = rows.map((row) => ({ row, score: feedScore(row, { ...signals, dailyAuthors }, now) }));
  scored.sort(
    (a, b) => b.score - a.score || new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime(),
  );
  const queue = scored.map((item) => item.row);
  const ranked = [];
  let last = null;
  while (queue.length) {
    // The best post whose author did not just post, or the best of what is left.
    const index = Math.max(0, queue.findIndex((row) => row.user_id !== last));
    const [row] = queue.splice(index, 1);
    ranked.push(row);
    last = row.user_id;
  }
  return ranked;
}

/** The page to serve, and the snapshot time the ranking uses (kept on the next cursor). */
function parseFeedCursor(before) {
  const match = typeof before === "string" ? CURSOR.exec(before) : null;
  if (!match) return { offset: 0, snapshot: Date.now() };
  return { offset: Number(match[1]), snapshot: match[2] ? Number(match[2]) : Date.now() };
}

module.exports = { CURSOR, DAILY_POSTS, feedScore, rankFeed, parseFeedCursor };
