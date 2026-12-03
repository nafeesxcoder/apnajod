const crypto = require('crypto');
const { query } = require('../config/db');
const { VISIBLE_TO_VIEWER, visibleParams } = require('./storyVisibility');

/**
 * The stickers people can use on a story - a poll, a question box and
 * @mentions - and the votes and answers on them. They are kept on the
 * story's row (as JSON) and in tables that are deleted with the story, so
 * after 24 hours nothing is left.
 */
const MAX_STICKERS = 8;
const MAX_MENTIONS = 5;
const MAX_ANSWER = 300;
/** Answers one person may send to one story. */
const MAX_ANSWERS_EACH = 5;
/** How many colour gradients an @mention sticker cycles through when tapped (the app has the same list). */
const MENTION_TONES = 5;
const MUSIC_STYLES = ['card', 'pill', 'lyrics'];
const LYRIC_FONTS = ['classic', 'box', 'glow'];

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/**
 * Stickers as sent by the app, checked: known kinds only, short texts,
 * positions inside the story, at most one poll, one question and five
 * mentions. Anything else is dropped.
 */
function cleanStickers(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  let polls = 0;
  let questions = 0;
  let mentions = 0;
  let musics = 0;
  for (const item of list.slice(0, 20)) {
    if (!item || typeof item !== 'object' || out.length >= MAX_STICKERS) continue;
    const id = String(item.id || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
    if (!id || seen.has(id)) continue;
    const place = {
      id,
      x: num(item.x, 0, 1, 0.5),
      y: num(item.y, 0, 1, 0.5),
      scale: num(item.scale, 0.3, 5, 1),
      rotation: num(item.rotation, -3600, 3600, 0) % 360,
    };
    if (item.kind === 'poll' && polls < 1) {
      const options = Array.isArray(item.options) ? item.options.map((o) => text(o, 25)) : [];
      if (options.length !== 2 || !options[0] || !options[1]) continue;
      out.push({ ...place, kind: 'poll', question: text(item.question, 80), options });
      polls += 1;
    } else if (item.kind === 'question' && questions < 1) {
      const prompt = text(item.prompt, 80);
      if (!prompt) continue;
      out.push({ ...place, kind: 'question', prompt });
      questions += 1;
    } else if (item.kind === 'mention' && mentions < MAX_MENTIONS) {
      const userId = String(item.userId || '').slice(0, 36);
      const username = text(item.username, 40);
      if (!userId || !username) continue;
      const tone = Number.isInteger(item.tone) && item.tone >= 0 && item.tone < MENTION_TONES ? item.tone : 0;
      out.push({ ...place, kind: 'mention', userId, username, tone });
      mentions += 1;
    } else if (item.kind === 'music' && musics < 1) {
      // The song's sticker: a card, a small pill, or the words as they play.
      const style = MUSIC_STYLES.includes(item.style) ? item.style : 'card';
      const lyricFont = LYRIC_FONTS.includes(item.lyricFont) ? item.lyricFont : 'classic';
      out.push({ ...place, kind: 'music', style, ...(style === 'lyrics' ? { lyricFont } : {}) });
      musics += 1;
    } else continue;
    seen.add(id);
  }
  return out;
}

/** Mentions of real, active members you have not blocked (and who have not blocked you). */
async function keepRealMentions(posterId, stickers) {
  const ids = [...new Set(stickers.filter((s) => s.kind === 'mention').map((s) => s.userId))].filter((id) => id !== posterId);
  if (!ids.length) return stickers.filter((s) => s.kind !== 'mention');
  const marks = ids.map(() => '?').join(', ');
  const rows = await query(
    `SELECT u.id, u.username FROM users u
      WHERE u.id IN (${marks}) AND u.deleted_at IS NULL AND u.deactivated_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM blocks b
                         WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                            OR (b.blocker_id = u.id AND b.blocked_id = ?))`,
    [...ids, posterId, posterId],
  );
  const real = new Map(rows.map((row) => [row.id, row.username]));
  return stickers
    .filter((s) => s.kind !== 'mention' || real.has(s.userId))
    .map((s) => (s.kind === 'mention' ? { ...s, username: real.get(s.userId) || s.username } : s));
}

function push(userId, payload) {
  return require('./pushService')
    .notifyUser(userId, payload)
    .catch(() => undefined);
}

async function usernameOf(userId) {
  const [row] = await query('SELECT username FROM users WHERE id = ? LIMIT 1', [userId]);
  return row?.username ? `@${row.username}` : 'Someone';
}

/** The chat message a mentioned person gets: the story itself, with "Add to your story". */
function mentionMessage({ type = 'story_mention', storyId, mediaUrl, who, text }) {
  return {
    id: crypto.randomUUID(),
    type,
    text: text || `${who} mentioned you in their story`,
    storyMention: { storyId, mediaUrl: mediaUrl || '', ownerUsername: who },
    createdAt: Date.now(),
    status: 'sent',
  };
}

/** Only matches can chat, so for anyone else the notification alone tells them. */
async function sendMentionMessage(fromId, toId, message) {
  try {
    await require('./chatService').sendMessage(toId, fromId, message);
  } catch {
    // Not matched (or chat unavailable): the notification still tells them.
  }
}

/**
 * The story a new story was added from, when the one sharing it was mentioned in
 * that story and it is still up: { storyId, posterId }, or null.
 */
async function mentionSource(userId, rawStoryId) {
  const id = String(rawStoryId || '').slice(0, 36);
  if (!id) return null;
  const [row] = await query(
    `SELECT s.id, s.user_id FROM stories s
       JOIN story_mentions sm ON sm.story_id = s.id AND sm.user_id = ?
      WHERE s.id = ? AND s.user_id <> ? AND s.expires_at > NOW(6) LIMIT 1`,
    [userId, id, userId],
  );
  return row ? { storyId: row.id, posterId: row.user_id } : null;
}

/**
 * Saves a story's mentions, tells each person, and sends each one a chat message with the story.
 * `source` is the story this one was added from (see mentionSource): the person who was
 * mentioned there is told they were added, not mentioned again.
 */
async function saveMentions(storyId, posterId, stickers, mediaUrl, source = null) {
  const ids = [...new Set(stickers.filter((s) => s.kind === 'mention').map((s) => s.userId))];
  if (!ids.length) return;
  for (const id of ids) {
    await query('INSERT IGNORE INTO story_mentions (story_id, user_id) VALUES (?, ?)', [storyId, id]);
  }
  const who = await usernameOf(posterId);
  // Tapping it opens their stories.
  for (const id of ids) {
    if (source && id === source.posterId) {
      const text = `${who} added your mention to their story`;
      push(id, { title: 'Apnajoda', body: text, storyUserId: posterId });
      await sendMentionMessage(posterId, id, mentionMessage({ type: 'story_mention_added', storyId, mediaUrl, who, text }));
    } else {
      push(id, { title: 'Apnajoda', body: `${who} mentioned you in their story`, storyUserId: posterId });
      await sendMentionMessage(posterId, id, mentionMessage({ storyId, mediaUrl, who }));
    }
  }
}

/**
 * A story you may see right now, or null: up for less than 24 hours, from
 * an active member, yours / public / a match's / one you are mentioned in,
 * and no block either way. The same rule as the stories row on Home.
 */
async function visibleStory(viewerId, storyId) {
  const [row] = await query(
    `SELECT s.id, s.user_id, s.stickers
       FROM stories s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > NOW(6)
        AND u.deleted_at IS NULL AND u.deactivated_at IS NULL
        AND ${VISIBLE_TO_VIEWER}
        AND NOT EXISTS (SELECT 1 FROM blocks b
                         WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                            OR (b.blocker_id = u.id AND b.blocked_id = ?))
      LIMIT 1`,
    [String(storyId || ''), ...visibleParams(viewerId), viewerId, viewerId],
  );
  return row || null;
}

const parse = (raw) => {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

async function pollCounts(storyId, stickerId) {
  const rows = await query(
    'SELECT choice, COUNT(*) AS n FROM story_votes WHERE story_id = ? AND sticker_id = ? GROUP BY choice',
    [storyId, stickerId],
  );
  const counts = [0, 0];
  for (const row of rows) if (row.choice === 0 || row.choice === 1) counts[row.choice] = Number(row.n);
  return counts;
}

/** One vote per person per poll; it cannot be changed (as on Instagram). Not on your own story. */
async function vote(viewerId, storyId, stickerId, choice) {
  const story = await visibleStory(viewerId, storyId);
  if (!story) throw fail(404, 'That story is not available.');
  if (story.user_id === viewerId) throw fail(400, 'You cannot vote on your own poll.');
  const sticker = parse(story.stickers).find((s) => s.id === stickerId && s.kind === 'poll');
  if (!sticker) throw fail(404, 'That poll is not on this story.');
  const pick = Number(choice);
  if (pick !== 0 && pick !== 1) throw fail(400, 'Choose one of the two answers.');
  await query('INSERT IGNORE INTO story_votes (story_id, sticker_id, user_id, choice) VALUES (?, ?, ?, ?)', [
    storyId,
    stickerId,
    viewerId,
    pick,
  ]);
  const [mine] = await query('SELECT choice FROM story_votes WHERE story_id = ? AND sticker_id = ? AND user_id = ?', [
    storyId,
    stickerId,
    viewerId,
  ]);
  return { counts: await pollCounts(storyId, stickerId), myVote: mine ? Number(mine.choice) : pick };
}

/** An answer to a question sticker; the story's owner sees it (and gets a push). */
async function answer(viewerId, storyId, stickerId, body) {
  const story = await visibleStory(viewerId, storyId);
  if (!story) throw fail(404, 'That story is not available.');
  if (story.user_id === viewerId) throw fail(400, 'You cannot answer your own question.');
  const sticker = parse(story.stickers).find((s) => s.id === stickerId && s.kind === 'question');
  if (!sticker) throw fail(404, 'That question is not on this story.');
  const reply = String(body ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_ANSWER);
  if (!reply) throw fail(400, 'Write something first.');
  const [{ n } = { n: 0 }] = await query('SELECT COUNT(*) AS n FROM story_answers WHERE story_id = ? AND user_id = ?', [
    storyId,
    viewerId,
  ]);
  if (Number(n) >= MAX_ANSWERS_EACH) throw fail(429, 'You have answered this story enough times.');
  const id = crypto.randomUUID();
  await query('INSERT INTO story_answers (id, story_id, sticker_id, user_id, body) VALUES (?, ?, ?, ?, ?)', [
    id,
    storyId,
    stickerId,
    viewerId,
    reply,
  ]);
  const who = await usernameOf(viewerId);
  const short = reply.replace(/\s+/g, ' ');
  push(story.user_id, { title: 'Apnajoda', body: `${who} answered your question: ${short.length > 70 ? `${short.slice(0, 69)}…` : short}` });
  return { ok: true };
}

/**
 * A mention added to a story that is already up, with the same limits as a
 * new story's stickers. Returns the list with the mention, or the same list
 * (added: false) when that person is already mentioned on it.
 */
function appendMention(stickers, sticker) {
  const mentions = stickers.filter((s) => s.kind === 'mention');
  if (mentions.some((s) => s.userId === sticker.userId)) return { stickers, added: false };
  if (mentions.length >= MAX_MENTIONS) throw fail(400, `You can mention up to ${MAX_MENTIONS} people.`);
  if (stickers.length >= MAX_STICKERS) throw fail(400, 'This story has no room for another sticker.');
  return { stickers: [...stickers, sticker], added: true };
}

/**
 * Mentions someone in your story after it is up (you only). The same rules as
 * when you share it: real members you have not blocked, and on a close-friends
 * story only people on your list. They are told, as usual.
 */
async function addMention(ownerId, storyId, targetId) {
  const [story] = await query(
    'SELECT id, user_id, stickers, audience, media_url FROM stories WHERE id = ? AND user_id = ? AND expires_at > NOW(6)',
    [String(storyId || ''), ownerId],
  );
  if (!story) throw fail(404, 'That story is not yours, or it has already gone.');
  const target = String(targetId || '').slice(0, 36);
  if (!target || target === ownerId) throw fail(400, 'Choose someone else to mention.');
  if (story.audience === 'close') {
    const closeIds = await require('./closeFriendsService').ids(ownerId);
    if (!closeIds.has(target)) throw fail(400, 'On a close-friends story you can only mention people on your list.');
  }
  const [real] = await keepRealMentions(ownerId, [{ kind: 'mention', userId: target }]);
  if (!real) throw fail(404, 'That person cannot be mentioned right now.');
  const [placed] = cleanStickers([
    { id: crypto.randomUUID(), kind: 'mention', x: 0.5, y: 0.7, scale: 1, rotation: 0, userId: target, username: real.username },
  ]);
  if (!placed) throw fail(400, 'That mention could not be added.');
  const { stickers, added } = appendMention(parse(story.stickers), placed);
  if (added) {
    await query('UPDATE stories SET stickers = ? WHERE id = ?', [JSON.stringify(stickers), story.id]);
    await saveMentions(story.id, ownerId, [placed], story.media_url);
  }
  return { ok: true, added, sticker: added ? placed : null };
}

/**
 * The mentioned person adds the story to their own story (Instagram's "Add to your
 * story"): a copy of the photo for 24 hours, and the one who mentioned them is told.
 */
async function addMentionedStory(userId, storyId) {
  const [row] = await query(
    `SELECT s.id, s.user_id, s.media_url FROM stories s
       JOIN story_mentions sm ON sm.story_id = s.id AND sm.user_id = ?
      WHERE s.id = ? AND s.expires_at > NOW(6) LIMIT 1`,
    [userId, String(storyId || '')],
  );
  if (!row) throw fail(404, 'That story is not available any more.');
  if (row.user_id === userId) throw fail(400, 'That is your own story.');
  // Added once: a second tap gives back the copy already on the story.
  const [mine] = await query(
    'SELECT id FROM stories WHERE user_id = ? AND media_url = ? AND expires_at > NOW(6) LIMIT 1',
    [userId, row.media_url],
  );
  if (mine) return { ok: true, added: false, storyId: mine.id };
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO stories (id, user_id, media_url, expires_at, audience)
     VALUES (?, ?, ?, NOW(6) + INTERVAL 24 HOUR, 'all')`,
    [id, userId, row.media_url],
  );
  const who = await usernameOf(userId);
  const text = `${who} added your mention to their story`;
  push(row.user_id, { title: 'Apnajoda', body: text, storyUserId: userId });
  await sendMentionMessage(userId, row.user_id, mentionMessage({ type: 'story_mention_added', storyId: row.id, mediaUrl: row.media_url, who, text }));
  return { ok: true, added: true, storyId: id };
}

const MEMBER = `u.id AS user_id, u.username,
  COALESCE(NULLIF(pr.first_name, ''), u.full_name, u.username) AS name,
  COALESCE(
    (SELECT ph.photo_url FROM profile_photos ph WHERE ph.user_id = u.id ORDER BY ph.position ASC LIMIT 1),
    u.avatar_url
  ) AS avatar`;
const member = (row) => ({ userId: row.user_id, username: row.username, name: row.name || row.username, avatarUrl: row.avatar || null });

/** For the story's owner: who voted what, and the answers. Nobody else can see this. */
async function responses(ownerId, storyId) {
  const [story] = await query('SELECT id FROM stories WHERE id = ? AND user_id = ? AND expires_at > NOW(6)', [
    String(storyId || ''),
    ownerId,
  ]);
  if (!story) throw fail(404, 'That story is not yours, or it has already gone.');
  const votes = await query(
    `SELECT v.sticker_id, v.choice, v.created_at, ${MEMBER}
       FROM story_votes v JOIN users u ON u.id = v.user_id LEFT JOIN profiles pr ON pr.user_id = u.id
      WHERE v.story_id = ? AND u.deleted_at IS NULL
      ORDER BY v.created_at DESC LIMIT 1000`,
    [storyId],
  );
  const answers = await query(
    `SELECT a.id, a.sticker_id, a.body, a.created_at, ${MEMBER}
       FROM story_answers a JOIN users u ON u.id = a.user_id LEFT JOIN profiles pr ON pr.user_id = u.id
      WHERE a.story_id = ? AND u.deleted_at IS NULL
      ORDER BY a.created_at DESC LIMIT 500`,
    [storyId],
  );
  const likes = await query(
    `SELECT l.created_at, ${MEMBER}
       FROM story_likes l JOIN users u ON u.id = l.user_id LEFT JOIN profiles pr ON pr.user_id = u.id
      WHERE l.story_id = ? AND u.deleted_at IS NULL
      ORDER BY l.created_at DESC LIMIT 1000`,
    [storyId],
  );
  // Seen by: newest first, with whether they liked it.
  const views = await query(
    `SELECT v.created_at, EXISTS (SELECT 1 FROM story_likes l WHERE l.story_id = v.story_id AND l.user_id = v.user_id) AS liked, ${MEMBER}
       FROM story_views v JOIN users u ON u.id = v.user_id LEFT JOIN profiles pr ON pr.user_id = u.id
      WHERE v.story_id = ? AND u.deleted_at IS NULL
      ORDER BY v.created_at DESC LIMIT 1000`,
    [storyId],
  );
  return {
    views: views.map((row) => ({ at: row.created_at, liked: !!Number(row.liked), user: member(row) })),
    likes: likes.map((row) => ({ at: row.created_at, user: member(row) })),
    votes: votes.map((row) => ({ stickerId: row.sticker_id, choice: Number(row.choice), at: row.created_at, user: member(row) })),
    answers: answers.map((row) => ({ id: row.id, stickerId: row.sticker_id, body: row.body, at: row.created_at, user: member(row) })),
  };
}

/** Story likes already pushed to the owner (kept in memory; stories last a day). */
const likePushed = new Set();

/**
 * The heart on someone's story. Anyone who can see the story can like it,
 * never their own. The like is deleted with the story after 24 hours.
 */
async function like(viewerId, storyId, liked = true) {
  const story = await visibleStory(viewerId, storyId);
  if (!story) throw fail(404, 'That story has already gone.');
  if (story.user_id === viewerId) throw fail(400, 'You cannot like your own story.');
  if (liked) {
    const added = await query('INSERT IGNORE INTO story_likes (story_id, user_id) VALUES (?, ?)', [story.id, viewerId]);
    // "@rahul liked your story" - once per person per story, so liking,
    // unliking and liking again does not send it twice.
    const key = `${story.id}:${viewerId}`;
    if (added.affectedRows && !likePushed.has(key)) {
      if (likePushed.size > 20000) likePushed.clear();
      likePushed.add(key);
      push(story.user_id, { title: 'Apnajoda', body: `${await usernameOf(viewerId)} liked your story`, storyUserId: story.user_id });
    }
  } else await query('DELETE FROM story_likes WHERE story_id = ? AND user_id = ?', [story.id, viewerId]);
  return { liked: !!liked };
}

/**
 * You watched someone's story: you go on its "Seen by" list, which only the
 * owner sees. Deleted with the story after 24 hours.
 */
async function view(viewerId, storyId) {
  const story = await visibleStory(viewerId, storyId);
  if (!story) throw fail(404, 'That story has already gone.');
  if (story.user_id === viewerId) return { seen: false };
  await query('INSERT IGNORE INTO story_views (story_id, user_id) VALUES (?, ?)', [story.id, viewerId]);
  return { seen: true };
}

/** Adds your own like to others' stories, and the like count to your own. */
async function withLikes(viewerId, people) {
  const stories = people.flatMap((person) => person.stories.map((story) => ({ story, mine: person.mine })));
  if (!stories.length) return;
  const ids = stories.map(({ story }) => story.id);
  const marks = ids.map(() => '?').join(', ');
  const mine = new Set(
    (await query(`SELECT story_id FROM story_likes WHERE user_id = ? AND story_id IN (${marks})`, [viewerId, ...ids])).map(
      (row) => row.story_id,
    ),
  );
  const ownIds = stories.filter((s) => s.mine).map(({ story }) => story.id);
  const counts = new Map();
  if (ownIds.length) {
    const rows = await query(
      `SELECT story_id, COUNT(*) AS n FROM story_likes WHERE story_id IN (${ownIds.map(() => '?').join(', ')}) GROUP BY story_id`,
      ownIds,
    );
    for (const row of rows) counts.set(row.story_id, Number(row.n));
  }
  // And how many have seen each of your own.
  const views = new Map();
  if (ownIds.length) {
    const rows = await query(
      `SELECT story_id, COUNT(*) AS n FROM story_views WHERE story_id IN (${ownIds.map(() => '?').join(', ')}) GROUP BY story_id`,
      ownIds,
    );
    for (const row of rows) views.set(row.story_id, Number(row.n));
  }
  for (const { story, mine: own } of stories) {
    if (own) {
      story.likeCount = counts.get(story.id) || 0;
      story.viewCount = views.get(story.id) || 0;
    } else story.liked = mine.has(story.id);
  }
}

/** Adds poll results (counts, and your own vote) to the stories on the row. */
async function withResults(viewerId, stories) {
  const ids = stories.filter((s) => s.stickers.some((k) => k.kind === 'poll')).map((s) => s.id);
  if (!ids.length) return stories;
  const marks = ids.map(() => '?').join(', ');
  const counts = await query(
    `SELECT story_id, sticker_id, choice, COUNT(*) AS n FROM story_votes
      WHERE story_id IN (${marks}) GROUP BY story_id, sticker_id, choice`,
    ids,
  );
  const mine = await query(`SELECT story_id, sticker_id, choice FROM story_votes WHERE user_id = ? AND story_id IN (${marks})`, [
    viewerId,
    ...ids,
  ]);
  const key = (storyId, stickerId) => `${storyId}|${stickerId}`;
  const tally = new Map();
  for (const row of counts) {
    const k = key(row.story_id, row.sticker_id);
    const list = tally.get(k) || [0, 0];
    if (row.choice === 0 || row.choice === 1) list[row.choice] = Number(row.n);
    tally.set(k, list);
  }
  const voted = new Map(mine.map((row) => [key(row.story_id, row.sticker_id), Number(row.choice)]));
  for (const story of stories) {
    story.stickers = story.stickers.map((s) =>
      s.kind === 'poll'
        ? { ...s, counts: tally.get(key(story.id, s.id)) || [0, 0], myVote: voted.has(key(story.id, s.id)) ? voted.get(key(story.id, s.id)) : null }
        : s,
    );
  }
  return stories;
}

module.exports = {
  like,
  view,
  withLikes,
  MAX_STICKERS,
  MAX_MENTIONS,
  MAX_ANSWER,
  MAX_ANSWERS_EACH,
  cleanStickers,
  keepRealMentions,
  saveMentions,
  mentionSource,
  visibleStory,
  vote,
  answer,
  addMention,
  appendMention,
  addMentionedStory,
  mentionMessage,
  responses,
  withResults,
  parseStickers: parse,
};
