const { query } = require("../config/db");
const { suspensionState } = require("../utils/suspension");

/**
 * The account's suspension as it stands now. A timed suspension that has run out is
 * lifted here, so the member gets back in on their next request or login.
 */
async function currentSuspension(userId) {
  const [account] = await query(
    `SELECT status, suspended_until,
            (suspended_until IS NOT NULL AND suspended_until <= NOW(6)) AS expired
       FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (!account) return { suspended: false, until: null };
  const expired = !!account.expired;
  if (account.status === "suspended" && expired) {
    await query(
      "UPDATE users SET status = 'active', suspended_until = NULL WHERE id = ? AND status = 'suspended' AND suspended_until <= NOW(6)",
      [userId],
    );
  }
  return suspensionState({ status: account.status, suspendedUntil: account.suspended_until, expired });
}

module.exports = { currentSuspension };
