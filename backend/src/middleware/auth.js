const { verifyAccessToken } = require('../utils/jwt');
const { ApiError } = require('./errorHandler');
const { query } = require('../config/db');
const sessionService = require('../services/sessionService');
const { currentSuspension } = require('../services/suspensionService');
const { suspendedMessage } = require('../utils/suspension');

// Backs the "last seen" feature: every authenticated request touches this
// user's last_active_at, which other screens read to show "Last seen 5
// minutes ago" / online status. Writing it on literally every request would
// be a write on nearly every API call, so this throttles to at most once
// every 30 seconds per user, kept in memory (fine for a single backend
// instance; a cold start just means the first request after a restart
// writes immediately).
const lastTouchByUser = new Map();
const TOUCH_THROTTLE_MS = 30 * 1000;

// The admin Growth page counts daily active members from member_active_days:
// one row per member per India day, written at most once a day each.
const IST_OFFSET_MS = 330 * 60 * 1000;
const activeDayByUser = new Map();

function indianDay(ms) {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function touchLastActive(userId) {
  const now = Date.now();
  const last = lastTouchByUser.get(userId) || 0;
  if (now - last < TOUCH_THROTTLE_MS) return;
  lastTouchByUser.set(userId, now);
  query('UPDATE users SET last_active_at = NOW(6) WHERE id = ?', [userId]).catch(
    () => undefined,
  );
  const day = indianDay(now);
  if (activeDayByUser.get(userId) !== day) {
    activeDayByUser.set(userId, day);
    query('INSERT IGNORE INTO member_active_days (user_id, day) VALUES (?, ?)', [userId, day]).catch(
      () => activeDayByUser.delete(userId),
    );
  }
}

// A suspension has to bite while the member is still holding a valid access
// token, or suspending someone means nothing for the next fifteen minutes -
// which is the whole window that matters in a harassment case. Reading the
// account on every request would be a query per poll, so this caches the
// answer briefly, the same way last-seen is throttled above.
const statusCache = new Map();
const STATUS_TTL_MS = 30 * 1000;

// The suspension as it stands (a timed one lifts itself once its time is up).
async function suspensionOf(userId) {
  const cached = statusCache.get(userId);
  if (cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.state;
  try {
    const state = await currentSuspension(userId);
    statusCache.set(userId, { state, at: Date.now() });
    return state;
  } catch {
    // A database hiccup must not lock everyone out.
    return { suspended: false, until: null };
  }
}

/** Called when an account is suspended so the next request sees it at once. */
function forgetAccountStatus(userId) {
  statusCache.delete(userId);
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(new ApiError(401, 'Missing or invalid Authorization header'));
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return next(new ApiError(401, 'Invalid or expired access token'));
  }

  const suspension = await suspensionOf(payload.sub);
  if (suspension.suspended) {
    return next(new ApiError(403, suspendedMessage(suspension.until)));
  }

  // A device signed out from "Where you're logged in" is refused at once, not at the access token's expiry.
  try {
    if (payload.sid && !(await sessionService.isSessionActive(payload.sid, payload.sub))) {
      return next(new ApiError(401, 'This device was signed out.'));
    }
  } catch (error) {
    return next(error);
  }
  req.user = { id: payload.sub, sid: payload.sid || null };
  touchLastActive(payload.sub);
  next();
}

module.exports = { requireAuth, forgetAccountStatus };
