const crypto = require("crypto");
const { query } = require("../config/db");
const { decrypt } = require("./fieldCrypto");
const billingService = require("./billingService");
const kundliService = require("./kundliService");
const limits = require("../config/billing");
const { ApiError } = require("../middleware/errorHandler");

const BIO_MAX_LENGTH = 500;
// Apnajoda is for adults. The app checks this too, but the API is the only
// check that cannot be skipped by calling it directly.
const MIN_AGE = 18;
/** A profile you passed on comes back into your introductions after this many days. */
const PASS_RETURN_DAYS = 14;
const MAX_AGE = 70;

/**
 * The age to save, or null when none was sent (which keeps the saved one).
 * Anything sent must be a whole number from 18 to 70.
 */
function cleanAge(value) {
  if (value === undefined || value === null || value === "") return null;
  const age = Number(value);
  if (!Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) {
    throw new ApiError(400, `You must be ${MIN_AGE} or older to use Apnajoda.`);
  }
  return age;
}

/** A link for your profile: https is added when left out; empty removes it. */
function cleanLink(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ApiError(400, "Enter a valid link, like https://example.com.");
  }
  if (!url.hostname.includes(".") || withScheme.length > 255) {
    throw new ApiError(400, "Enter a valid link, like https://example.com.");
  }
  return url.toString();
}

async function getFullProfile(userId) {
  const [profile] = await query("SELECT * FROM profiles WHERE user_id = ?", [
    userId,
  ]);
  const photos = await query(
    "SELECT id, photo_url, position FROM profile_photos WHERE user_id = ? ORDER BY position ASC",
    [userId],
  );
  const vibes = await query(
    "SELECT vibe FROM profile_vibes WHERE user_id = ?",
    [userId],
  );
  const [intent] = await query(
    "SELECT * FROM profile_intent WHERE user_id = ?",
    [userId],
  );
  const [prefs] = await query(
    "SELECT * FROM matching_preferences WHERE user_id = ?",
    [userId],
  );
  const [mode] = await query(
    "SELECT mode FROM experience_mode WHERE user_id = ?",
    [userId],
  );

  const hobbies = profile?.hobbies ? safeParseJson(profile.hobbies, []) : [];
  const trust = await billingService.trustStatus(userId);
  const [account] = await query("SELECT username, message_from FROM users WHERE id = ?", [userId]);

  return {
    username: account?.username || "",
    messageFrom: account?.message_from || "everyone",
    profile: profile
      ? {
          ...profile,
          hobbies,
          blue_tick: trust.blueTick,
        }
      : null,
    photos: photos.map((p) => p.photo_url),
    vibes: vibes.map((v) => v.vibe),
    intent: intent || null,
    preferences: prefs
      ? {
          ...prefs,
          cities: safeParseJson(prefs.cities, []),
          intents: safeParseJson(prefs.intents, []),
          must_have_vibes: safeParseJson(prefs.must_have_vibes, []),
        }
      : null,
    experienceMode: mode?.mode || "seeking",
  };
}

function safeParseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function upsertProfile(userId, input) {
  const {
    firstName,
    gender,
    age,
    height,
    city,
    profession,
    religion,
    community,
    about,
    bio,
    hobbies,
  } = input;

  const rawAbout = bio !== undefined ? bio : about;
  const profileAbout =
    rawAbout === undefined || rawAbout === null
      ? null
      : String(rawAbout).trim();

  if (profileAbout !== null && profileAbout.length > BIO_MAX_LENGTH) {
    throw new ApiError(
      400,
      `Bio must be ${BIO_MAX_LENGTH} characters or less.`,
    );
  }

  const profileAge = cleanAge(age);

  const profileHobbies = Array.isArray(hobbies)
    ? JSON.stringify(hobbies)
    : null;

  await query(
    `INSERT INTO profiles (user_id, first_name, gender, age, height, city, profession, religion, community, about, hobbies)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       first_name = VALUES(first_name), gender = VALUES(gender), age = COALESCE(VALUES(age), age),
       height = VALUES(height), city = VALUES(city), profession = VALUES(profession),
       religion = VALUES(religion), community = VALUES(community),
       about = COALESCE(VALUES(about), about),
       hobbies = COALESCE(VALUES(hobbies), hobbies)`,
    [
      userId,
      firstName || null,
      gender || null,
      profileAge,
      height || null,
      city || null,
      profession || null,
      religion || null,
      community || null,
      profileAbout,
      profileHobbies,
    ],
  );
  if (input.link !== undefined) {
    await query("UPDATE profiles SET link = ? WHERE user_id = ?", [cleanLink(input.link), userId]);
  }
}

/**
 * Pose selfie.
 *
 * A plain selfie proves little: anyone can send a photo of someone else.
 * Before taking the selfie the member is given one random pose, and the
 * admin approves only when the selfie shows that pose AND the face matches
 * the profile photos. A stolen or old photo will not have the pose in it.
 *
 * None of these depend on left or right - a front camera mirrors, so the
 * reviewer could not tell which hand was which.
 */
const VERIFICATION_POSES = [
  { code: "thumbs_up", emoji: "👍", text: "Give a thumbs up next to your face" },
  { code: "two_fingers", emoji: "✌️", text: "Hold up two fingers (peace sign)" },
  { code: "three_fingers", emoji: "🤟", text: "Hold up three fingers" },
  { code: "four_fingers", emoji: "🖐️", text: "Hold up four fingers, thumb folded in" },
  { code: "open_palm", emoji: "✋", text: "Show your open palm to the camera" },
  { code: "ok_sign", emoji: "👌", text: "Make an OK sign next to your face" },
  { code: "point_nose", emoji: "☝️", text: "Point at your nose with one finger" },
  { code: "hand_on_head", emoji: "🙆", text: "Put one hand on top of your head" },
  { code: "touch_ear", emoji: "👂", text: "Touch your ear with one hand" },
  { code: "call_me", emoji: "🤙", text: "Make a call-me sign next to your face" },
];

/** How long a pose stays valid. Long enough to take the photo, not to fake it. */
const POSE_VALID_MINUTES = 15;

function poseByCode(code) {
  return VERIFICATION_POSES.find((pose) => pose.code === code) || null;
}

/** Hand out a fresh random pose, never the same one twice in a row. */
async function issueVerificationPose(userId, random = Math.random) {
  const [row] = await query(
    "SELECT verification_pose FROM profiles WHERE user_id = ?",
    [userId],
  );
  if (!row) {
    throw new ApiError(400, "Complete your profile before verifying");
  }
  const choices = VERIFICATION_POSES.filter(
    (pose) => pose.code !== row.verification_pose,
  );
  const pose = choices[Math.floor(random() * choices.length)] || choices[0];
  await query(
    `UPDATE profiles
        SET verification_pose = ?,
            verification_pose_issued_at = UTC_TIMESTAMP()
      WHERE user_id = ?`,
    [pose.code, userId],
  );
  return { ...pose, validMinutes: POSE_VALID_MINUTES };
}

/**
 * Only accepted against a pose issued in the last few minutes. The check
 * and the write are one statement, so there is no gap between them, and
 * the pose is spent on success - the same pose cannot be submitted twice.
 * The pose code itself stays on the row so the reviewer can see it.
 */
async function submitVerification(userId, selfieUrl) {
  const result = await query(
    `UPDATE profiles
     SET selfie_uri = ?,
         verification_status = 'pending',
         verified = 0,
         verification_pose_issued_at = NULL
     WHERE user_id = ?
       AND verification_pose IS NOT NULL
       AND verification_pose_issued_at > UTC_TIMESTAMP() - INTERVAL ${POSE_VALID_MINUTES} MINUTE`,
    [selfieUrl, userId],
  );
  if ((result?.affectedRows ?? 0) === 0) {
    throw new ApiError(
      409,
      "Your pose has expired. Get a new pose and take the selfie again.",
    );
  }
}

async function listPendingVerifications(limit = 50) {
  const rows = await query(
    `SELECT u.id AS user_id, u.username, u.phone, u.avatar_url,
            p.first_name, p.age, p.city, p.gender, p.selfie_uri,
            p.verification_pose, p.verification_status, p.updated_at
       FROM profiles p
       JOIN users u ON u.id = p.user_id
      WHERE p.verification_status = 'pending'
        AND u.deleted_at IS NULL
      ORDER BY p.updated_at ASC
      LIMIT ${Number(limit)}`,
  );
  for (const row of rows) row.phone = decrypt(row.phone);
  if (!rows.length) return rows;

  // The profile photos go alongside the selfie, so the reviewer compares
  // faces side by side instead of approving a selfie on its own.
  const ids = rows.map((row) => row.user_id);
  const photoRows = await query(
    `SELECT user_id, photo_url FROM profile_photos
      WHERE user_id IN (${ids.map(() => "?").join(",")})
      ORDER BY user_id, position ASC`,
    ids,
  );
  const photosByUser = new Map();
  for (const photo of photoRows) {
    const list = photosByUser.get(photo.user_id) ?? [];
    list.push(photo.photo_url);
    photosByUser.set(photo.user_id, list);
  }

  return rows.map((row) => {
    const photos = photosByUser.get(row.user_id) ?? [];
    return {
      ...row,
      pose: poseByCode(row.verification_pose),
      photos: photos.length ? photos : [row.avatar_url].filter(Boolean),
    };
  });
}

async function setVerificationStatus(userId, status) {
  if (!["none", "pending", "approved", "rejected"].includes(status)) {
    throw new Error(`Unknown verification status: ${status}`);
  }
  await query(
    `UPDATE profiles
        SET verification_status = ?,
            verified = ?
      WHERE user_id = ?`,
    [status, status === "approved" ? 1 : 0, userId],
  );
  return { userId, status };
}

async function replacePhotos(userId, photoUrls) {
  await query("DELETE FROM profile_photos WHERE user_id = ?", [userId]);
  for (let i = 0; i < photoUrls.length; i += 1) {
    await query(
      "INSERT INTO profile_photos (id, user_id, photo_url, position) VALUES (?, ?, ?, ?)",
      [crypto.randomUUID(), userId, photoUrls[i], i],
    );
  }
}

async function replaceVibes(userId, vibes) {
  await query("DELETE FROM profile_vibes WHERE user_id = ?", [userId]);
  const uniqueVibes = [...new Set(vibes)];
  for (const vibe of uniqueVibes) {
    await query(
      "INSERT IGNORE INTO profile_vibes (user_id, vibe) VALUES (?, ?)",
      [userId, vibe],
    );
  }
}

async function upsertIntent(userId, input) {
  const { intent, timeline, children, family, relocation } = input;
  await query(
    `INSERT INTO profile_intent (user_id, intent, timeline, children, family, relocation)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       intent = VALUES(intent), timeline = VALUES(timeline), children = VALUES(children),
       family = VALUES(family), relocation = VALUES(relocation)`,
    [
      userId,
      intent || null,
      timeline || null,
      children || null,
      family || null,
      relocation || null,
    ],
  );
}

async function upsertPreferences(userId, input) {
  const {
    lookingFor,
    minAge,
    maxAge,
    cities,
    intents,
    mustHaveVibes,
    familyPriority,
    children,
    marriageTimeline,
    relocation,
    distancePreference,
    smartDiscovery,
  } = input;
  await query(
    `INSERT INTO matching_preferences
       (user_id, looking_for, min_age, max_age, cities, intents, must_have_vibes,
        family_priority, children, marriage_timeline, relocation, distance_preference, smart_discovery)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       looking_for = VALUES(looking_for), min_age = VALUES(min_age), max_age = VALUES(max_age),
       cities = VALUES(cities), intents = VALUES(intents), must_have_vibes = VALUES(must_have_vibes),
       family_priority = VALUES(family_priority), children = VALUES(children),
       marriage_timeline = VALUES(marriage_timeline), relocation = VALUES(relocation),
       distance_preference = VALUES(distance_preference), smart_discovery = VALUES(smart_discovery)`,
    [
      userId,
      lookingFor || "everyone",
      minAge ?? 21,
      maxAge ?? 45,
      JSON.stringify(cities || []),
      JSON.stringify(intents || []),
      JSON.stringify(mustHaveVibes || []),
      familyPriority || null,
      children || null,
      marriageTimeline || null,
      relocation || null,
      distancePreference ?? null,
      smartDiscovery ? 1 : 0,
    ],
  );
}

async function setExperienceMode(userId, mode) {
  await query(
    `INSERT INTO experience_mode (user_id, mode) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE mode = VALUES(mode)`,
    [userId, mode],
  );
}

async function markOnboardingComplete(userId) {
  await query("UPDATE profiles SET onboarding_complete = 1 WHERE user_id = ?", [
    userId,
  ]);
}

/**
 * Find People's chips. "active" is online right now: the same 45 seconds as
 * the green dot, never a member who hid their activity, and nothing for a
 * viewer who hid theirs. "new" joined in the last 7 days.
 */
const DISCOVER_FILTERS = {
  active: {
    sql: "AND COALESCE(u.hide_activity, 0) = 0 AND u.last_active_at > NOW(6) - INTERVAL 45 SECOND AND (SELECT COALESCE(me.hide_activity, 0) FROM users me WHERE me.id = ?) = 0",
    params: (userId) => [userId],
  },
  new: {
    sql: "AND u.created_at > NOW(6) - INTERVAL 7 DAY",
    params: () => [],
  },
};

async function findMatches(userId, limit = 20, filter = "all") {
  const [myPrefs] = await query(
    "SELECT * FROM matching_preferences WHERE user_id = ?",
    [userId],
  );
  // Kundli: my Rashi/Nakshatra for the Gun badge, and a Premium "Gun 18+".
  const [me] = await query("SELECT rashi, nakshatra, gender FROM profiles WHERE user_id = ?", [userId]);
  const minGun = me?.rashi && myPrefs?.min_gun && (await billingService.isPremium(userId)) ? Number(myPrefs.min_gun) : 0;
  // With a Gun filter on, look at more people so the deck still fills.
  const pool = minGun ? Math.min(Number(limit) * 3, 150) : Number(limit);
  const minAge = myPrefs?.min_age ?? 21;
  const maxAge = myPrefs?.max_age ?? 45;
  const lookingFor = myPrefs?.looking_for || "everyone";
  const wantGender =
    lookingFor === "women" ? "woman" : lookingFor === "men" ? "man" : null;

  // Everyone's age range counts until it is made a Premium feature.
  const premium = !limits.premiumAgeFilter() || (await billingService.isPremium(userId));
  const ageClause = premium
    ? "AND (p.age IS NULL OR p.age BETWEEN ? AND ?)"
    : "";
  const ageParams = premium ? [minAge, maxAge] : [];

  // Cities and "what are you looking for" from Match Filters: people who
  // fit them come first. Not a hard filter - with few members a strict one
  // would leave the deck empty.
  const cities = safeParseJson(myPrefs?.cities, []).map((c) => String(c).trim().toLowerCase()).filter(Boolean).slice(0, 10);
  const intents = safeParseJson(myPrefs?.intents, []).map((c) => String(c).trim().toLowerCase()).filter(Boolean).slice(0, 6);
  const cityClause = cities.length ? cities.map(() => "LOWER(p.city) LIKE ?").join(" OR ") : "0";
  const intentClause = intents.length ? intents.map(() => "LOWER(pi.intent) LIKE ?").join(" OR ") : "0";
  const fitParams = [...cities.map((c) => `${c}%`), ...intents.map((i) => `%${i}%`)];

  const discoverFilter = Object.prototype.hasOwnProperty.call(DISCOVER_FILTERS, filter)
    ? DISCOVER_FILTERS[filter]
    : null;
  const filterSql = discoverFilter ? discoverFilter.sql : "";
  const filterParams = discoverFilter ? discoverFilter.params(userId) : [];

  const candidates = await query(
    `SELECT
       u.id AS user_id, u.username,
       p.first_name, p.gender, p.age, p.height, p.city, p.profession,
       p.religion, p.community, p.about, p.verified, p.hobbies,
       p.rashi, p.nakshatra, p.manglik,
       ${billingService.blueTickSql("u.id", "p.verified")} AS blue_tick,
       EXISTS (
         SELECT 1 FROM boosts b
          WHERE b.user_id = u.id AND b.ends_at > UTC_TIMESTAMP(6)
       ) AS boosted,
       CASE
         WHEN (? IS NULL OR p.gender = ?)
          ${ageClause}
         THEN 0 ELSE 1
       END AS off_preference,
       (CASE WHEN ${cityClause} THEN 1 ELSE 0 END)
         + (CASE WHEN ${intentClause} THEN 1 ELSE 0 END) AS fits_filters
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN profile_intent pi ON pi.user_id = u.id
     WHERE u.id != ?
       AND u.deleted_at IS NULL
       AND u.deactivated_at IS NULL
       -- Never show anyone under 18, even one saved before the age check.
       AND (p.age IS NULL OR p.age >= ${MIN_AGE})
       AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
       AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
       -- Liked stays out. Passed comes back after ${PASS_RETURN_DAYS} days, a second chance.
       AND u.id NOT IN (SELECT target_id FROM match_decisions
                         WHERE actor_id = ?
                           AND (decision = 'interested'
                                OR updated_at > NOW() - INTERVAL ${PASS_RETURN_DAYS} DAY))
       ${filterSql}
     ORDER BY
       off_preference ASC,
       fits_filters DESC,
       -- Blue tick members come first among the people who fit. They pay
       -- for Pro, and they are selfie-verified, so this also puts
       -- real people at the top. They never jump above someone who fits
       -- the viewer's preferences.
       blue_tick DESC,
       (p.first_name IS NULL OR p.first_name = '') ASC,
       p.updated_at DESC,
       u.created_at DESC
     LIMIT ${pool}`,
    [wantGender, wantGender, ...ageParams, ...fitParams, userId, userId, userId, userId, ...filterParams],
  );

  // The Gun Milan with each person (when both have a Rashi).
  for (const candidate of candidates) {
    candidate.gun = kundliService.gunBadge(me, candidate);
  }
  if (minGun) {
    // Below the member's Gun score: out. No kundli: kept, after the rest.
    const fits = candidates.filter((c) => c.gun && c.gun.full && c.gun.score >= minGun);
    const unknown = candidates.filter((c) => !c.gun || !c.gun.full);
    candidates.splice(0, candidates.length, ...[...fits, ...unknown].slice(0, Number(limit)));
  }

  // Boosted members get a few spaced places in the deck; the rest is as before.
  const boosted = await boostedCandidates(userId, DECK_BOOST_CAP * 2, "decided");
  for (const b of boosted) {
    b.gun = kundliService.gunBadge(me, b);
  }
  const deck = mixInBoosted(candidates, boosted, Number(limit));
  if (!deck.length) return [];
  return toMatches(deck);
}

/**
 * Turn candidate rows into member objects for the deck and the Home row:
 * photos, vibes and intents, and the Gun badge already set on each candidate.
 */
async function toMatches(candidates) {
  const candidateIds = candidates.map((c) => c.user_id);
  const placeholders = candidateIds.map(() => "?").join(",");

  const allPhotos = await query(
    `SELECT user_id, photo_url FROM profile_photos
     WHERE user_id IN (${placeholders})
     ORDER BY user_id, position ASC`,
    candidateIds,
  );
  const photosByUser = {};
  for (const row of allPhotos) {
    if (!photosByUser[row.user_id]) photosByUser[row.user_id] = [];
    photosByUser[row.user_id].push(row.photo_url);
  }

  const allVibes = await query(
    `SELECT user_id, vibe FROM profile_vibes WHERE user_id IN (${placeholders})`,
    candidateIds,
  );
  const vibesByUser = {};
  for (const row of allVibes) {
    if (!vibesByUser[row.user_id]) vibesByUser[row.user_id] = [];
    vibesByUser[row.user_id].push(row.vibe);
  }

  const allIntents = await query(
    `SELECT user_id, intent, timeline, children, family, relocation
     FROM profile_intent WHERE user_id IN (${placeholders})`,
    candidateIds,
  );
  const intentByUser = {};
  for (const row of allIntents) {
    intentByUser[row.user_id] = row;
  }

  return candidates.map((candidate) => {
    const hobbies = candidate.hobbies
      ? safeParseJson(candidate.hobbies, [])
      : [];
    const photos = photosByUser[candidate.user_id] || [];
    const vibes = vibesByUser[candidate.user_id] || [];
    const intentRow = intentByUser[candidate.user_id];
    return {
      id: candidate.user_id,
      profileId: candidate.user_id,
      matchId: candidate.user_id,
      name: candidate.first_name || candidate.username || "Member",
      age: candidate.age || 0,
      city: candidate.city || "",
      profession: candidate.profession || "",
      gender: candidate.gender || "nonbinary",
      intent: intentRow?.intent || "",
      match: "Great Match",
      verified: candidate.verified === 1,
      blueTick: Number(candidate.blue_tick) === 1,
      // A boost is running right now (ends_at in the future).
      boosted: Number(candidate.boosted) === 1,
      // Gun Milan with the viewer (only when both added their Rashi).
      gun: candidate.gun ?? null,
      manglik: candidate.manglik === "yes" ? true : candidate.manglik === "no" ? false : null,
      // Outside the viewer's stated preferences (shown only when the deck
      // would otherwise run dry). Daily picks leave these out.
      offPreference: Number(candidate.off_preference) === 1,
      vibes,
      photo: photos[0] || "",
      photos,
      about: candidate.about || "",
      hobbies,
      values: "",
      goals: "",
      timeline: intentRow?.timeline || "",
      children: intentRow?.children || "",
      family: intentRow?.family || "",
      relocation: intentRow?.relocation || "",
      languages: [],
      interests: [],
      familyPriority: "balanced",
      vouches: { count: 0, qualities: [] },
    };
  });
}

/** How many boosted members the deck may show: a few spaced places, never the whole deck. */
const DECK_BOOST_CAP = 5;
/** Boosted members in the Home row. */
const HOME_BOOST_ROW = 10;

/**
 * Members whose boost is running right now, shaped like the deck's rows. A
 * fresh random sample each time, so the same few never take every place, and
 * the Home row rotates. `exclude` is "passed" (the Home row: a recent pass is
 * hidden, a liked member still shows) or "decided" (the deck: liked and passed
 * are hidden). Blocks either way, deleted, deactivated and under-18 accounts,
 * and yourself never show.
 */
async function boostedCandidates(userId, limit, exclude = "passed") {
  const decisionSql =
    exclude === "decided"
      ? `AND u.id NOT IN (SELECT target_id FROM match_decisions
                           WHERE actor_id = ?
                             AND (decision = 'interested' OR updated_at > NOW() - INTERVAL ${PASS_RETURN_DAYS} DAY))`
      : `AND u.id NOT IN (SELECT target_id FROM match_decisions
                           WHERE actor_id = ? AND decision = 'pass'
                             AND updated_at > NOW() - INTERVAL ${PASS_RETURN_DAYS} DAY)`;
  return query(
    `SELECT
       u.id AS user_id, u.username,
       p.first_name, p.gender, p.age, p.height, p.city, p.profession,
       p.religion, p.community, p.about, p.verified, p.hobbies,
       p.rashi, p.nakshatra, p.manglik,
       ${billingService.blueTickSql("u.id", "p.verified")} AS blue_tick,
       1 AS boosted,
       0 AS off_preference,
       0 AS fits_filters
     FROM users u
     JOIN (SELECT user_id FROM boosts WHERE ends_at > UTC_TIMESTAMP(6) GROUP BY user_id) lb ON lb.user_id = u.id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id != ?
       AND u.deleted_at IS NULL
       AND u.deactivated_at IS NULL
       AND (p.age IS NULL OR p.age >= ${MIN_AGE})
       AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
       AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
       ${decisionSql}
     ORDER BY RAND()
     LIMIT ${Math.max(1, Math.min(50, Number(limit) || 10))}`,
    [userId, userId, userId, userId],
  );
}

/**
 * The deck: the normal candidates in their order, with up to DECK_BOOST_CAP
 * boosted members set in every fourth place (from the third), so boosted
 * members are seen without taking over. A boosted member never appears twice.
 */
function mixInBoosted(normal, boosted, limit) {
  const capped = boosted.slice(0, DECK_BOOST_CAP);
  const boostedIds = new Set(capped.map((b) => b.user_id));
  const rest = normal.filter((c) => !boostedIds.has(c.user_id));
  const out = [];
  let b = 0;
  let r = 0;
  while (out.length < limit && (b < capped.length || r < rest.length)) {
    const boostSlot = out.length % 4 === 2 && b < capped.length;
    if (boostSlot || r >= rest.length) out.push(capped[b++]);
    else out.push(rest[r++]);
  }
  return out;
}

/**
 * The members whose boost is running right now, for the Home row (a random
 * sample of up to HOME_BOOST_ROW, so the row rotates).
 */
async function findBoostedMembers(userId, limit = HOME_BOOST_ROW) {
  const [me] = await query("SELECT rashi, nakshatra, gender FROM profiles WHERE user_id = ?", [userId]);
  const candidates = await boostedCandidates(userId, limit, "passed");
  if (!candidates.length) return [];
  for (const candidate of candidates) {
    candidate.gun = kundliService.gunBadge(me, candidate);
  }
  return toMatches(candidates);
}

/**
 * Save my Rashi, Nakshatra and Manglik (all optional), and - for Premium -
 * the lowest Gun score I want to see. The Nakshatra has to lie in the Rashi.
 */
async function saveKundli(userId, input) {
  const toInt = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  const rashi = toInt(input?.rashi);
  const nakshatra = rashi ? toInt(input?.nakshatra) : null;
  if (rashi !== null && !kundliService.validPair(rashi, nakshatra)) {
    throw new ApiError(400, "That Nakshatra is not in that Rashi.");
  }
  const manglik = ["yes", "no", "unknown"].includes(input?.manglik) ? input.manglik : null;
  await query("UPDATE profiles SET rashi = ?, nakshatra = ?, manglik = ? WHERE user_id = ?", [rashi, nakshatra, manglik, userId]);

  if (input && Object.prototype.hasOwnProperty.call(input, "minGun")) {
    const minGun = toInt(input.minGun);
    if (minGun !== null) {
      if (!Number.isInteger(minGun) || minGun < 1 || minGun > 36) throw new ApiError(400, "The Gun score is 1 to 36.");
      if (!(await billingService.isPremium(userId))) throw new ApiError(402, "The Gun filter is part of Premium.");
    }
    await query(
      `INSERT INTO matching_preferences (user_id, min_gun) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE min_gun = VALUES(min_gun)`,
      [userId, minGun],
    );
  }
  return { rashi, nakshatra, manglik };
}

/**
 * The Gun Milan with someone, for the sheet. Everyone sees the score;
 * the eight kootas one by one are for Premium.
 */
async function kundliWith(userId, otherId) {
  const rows = await query("SELECT user_id, rashi, nakshatra, manglik, gender, first_name FROM profiles WHERE user_id IN (?, ?)", [userId, otherId]);
  const me = rows.find((r) => r.user_id === userId) ?? null;
  const them = rows.find((r) => r.user_id === otherId) ?? null;
  const premium = await billingService.isPremium(userId);
  const result = me && them ? kundliService.gunMilan(me, them) : null;
  const manglik = (v) => (v === "yes" ? true : v === "no" ? false : null);
  return {
    premium,
    mine: me ? { ...kundliService.describe(me), manglik: manglik(me.manglik) } : null,
    theirs: them ? { ...kundliService.describe(them), manglik: manglik(them.manglik), name: them.first_name ?? null } : null,
    result: result
      ? {
          total: result.total,
          max: result.max,
          full: result.full,
          band: result.band,
          kootas: premium ? result.kootas : null,
        }
      : null,
  };
}

/** Saves only your profile link and its title; the rest of the profile is left as it is. Empty removes both. */
async function setLink(userId, raw, rawTitle) {
  const link = cleanLink(raw);
  const title = link ? String(rawTitle ?? "").trim().slice(0, 60) || null : null;
  await query(
    "INSERT INTO profiles (user_id, link, link_title) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE link = VALUES(link), link_title = VALUES(link_title)",
    [userId, link, title],
  );
  return { link, linkTitle: title };
}

/**
 * Change your username. The first change is free; after that, a new one is
 * allowed 15 days after the last change, like Instagram.
 */
async function changeUsername(userId, raw) {
  const users = require("./userService");
  const problem = users.validateUsername(raw);
  if (problem) throw new ApiError(400, problem);
  const name = users.normalizeUsername(raw);
  const [user] = await query("SELECT username, username_changed_at FROM users WHERE id = ?", [userId]);
  if (!user) throw new ApiError(404, "That account is not available.");
  if (user.username === name) return { username: name };
  if (user.username_changed_at) {
    const daysSince = (Date.now() - new Date(user.username_changed_at).getTime()) / (24 * 60 * 60 * 1000);
    if (daysSince < 15) {
      const left = Math.ceil(15 - daysSince);
      throw new ApiError(429, `You can change your username again in ${left} ${left === 1 ? "day" : "days"}.`);
    }
  }
  if (!(await users.isUsernameAvailable(name))) throw new ApiError(409, "That username is taken.");
  await query("UPDATE users SET username = ?, username_changed_at = NOW(6) WHERE id = ?", [name, userId]);
  return { username: name };
}

/** Who may message you: everyone, or only people you have matched with. */
async function setMessageFrom(userId, value) {
  if (value !== "everyone" && value !== "matches") {
    throw new ApiError(400, "Choose everyone or matches.");
  }
  await query("UPDATE users SET message_from = ? WHERE id = ?", [value, userId]);
  return { messageFrom: value };
}

module.exports = {
  setMessageFrom,
  changeUsername,
  setLink,
  getFullProfile,
  upsertProfile,
  cleanAge,
  PASS_RETURN_DAYS,
  VERIFICATION_POSES,
  issueVerificationPose,
  submitVerification,
  listPendingVerifications,
  setVerificationStatus,
  replacePhotos,
  replaceVibes,
  upsertIntent,
  upsertPreferences,
  setExperienceMode,
  markOnboardingComplete,
  findMatches,
  findBoostedMembers,
  mixInBoosted,
  DECK_BOOST_CAP,
  saveKundli,
  kundliWith,
};
