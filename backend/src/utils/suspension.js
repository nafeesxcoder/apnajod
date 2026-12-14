/**
 * Suspensions. An admin can suspend an account for a number of hours, after which it
 * lifts by itself; or with no end, until an admin restores it.
 */

/** The longest a suspension can run: a year. */
const MAX_SUSPEND_HOURS = 24 * 365;

/**
 * The hours an admin picked. Nothing (or 0) means until an admin restores the account;
 * otherwise a whole number of hours from 1 to a year. `ok` is false for anything else.
 */
function parseSuspendHours(value) {
  if (value === undefined || value === null || value === "" || value === 0 || value === "0") {
    return { ok: true, hours: null };
  }
  const hours = Number(value);
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_SUSPEND_HOURS) return { ok: false, hours: null };
  return { ok: true, hours };
}

/**
 * Whether the account is suspended right now. A timed suspension that has run out
 * (`expired`) is lifted, not suspended.
 */
function suspensionState({ status, suspendedUntil, expired }) {
  if (status !== "suspended" || expired) return { suspended: false, until: null };
  return { suspended: true, until: suspendedUntil ? new Date(suspendedUntil) : null };
}

/** What a suspended member is told. */
function suspendedMessage(until) {
  if (!until) return "This account has been suspended.";
  const when = new Date(until).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `This account is suspended until ${when}.`;
}

module.exports = { MAX_SUSPEND_HOURS, parseSuspendHours, suspensionState, suspendedMessage };
