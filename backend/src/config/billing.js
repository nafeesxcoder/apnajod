/**
 * The numbers behind the paid features.
 *
 * Prices live in the billing_plans table, because changing one should not
 * need a deploy. These are the limits instead - how generous the free tier
 * is, how long a boost runs - and they are env-overridable so they can be
 * tuned on the server while we learn what converts.
 */
const number = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

module.exports = {
  /**
   * Likes a free member gets per day (5); Plus and Pro have no limit. The
   * next like on a free plan sends the member to the plans (bought through
   * Google Play). 0 means no limit; FREE_DAILY_LIKES overrides it.
   */
  freeDailyLikes: () => number("FREE_DAILY_LIKES", 5),

  /**
   * The age range is a Plus/Pro filter: a free member sees every age, and the
   * filter screen says so with a way to unlock it. PREMIUM_AGE_FILTER=0 turns
   * it back on for everyone.
   */
  premiumAgeFilter: () => number("PREMIUM_AGE_FILTER", 1) === 1,

  /** How long one boost puts a member at the top of other decks. */
  boostMinutes: () => number("BOOST_MINUTES", 30),

  /**
   * How many likers a free member sees in full (1); the rest show as "Someone
   * liked your profile" with "See who", which opens the plans. 0 means all.
   */
  freeVisibleLikers: () => number("FREE_VISIBLE_LIKERS", 1),

  /**
   * What each paid plan hands out every week (Monday, India time). These
   * match what the Premium screen promises - change both together.
   */
  weeklyAllowance: {
    premium: { boost: 1, superlike: 2 },
    pro: { boost: 3, superlike: 5 },
  },

  /** India only, so the day that a like allowance resets on is the IST day. */
  indiaOffsetMinutes: 330,
};
