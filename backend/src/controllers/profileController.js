const path = require("path");
const asyncHandler = require("../utils/asyncHandler");
const { ApiError } = require("../middleware/errorHandler");
const profileService = require("../services/profileService");
const referralService = require("../services/referralService");
const profileRewardService = require("../services/profileRewardService");
const env = require("../config/env");

const getMyProfile = asyncHandler(async (req, res) => {
  // Members whose profile was already complete before this reward existed
  // get it the next time they open the app.
  const reward = await profileRewardService.rewardIfComplete(req.user.id);
  const data = await profileService.getFullProfile(req.user.id);
  const completionRewardClaimed = await profileRewardService.claimed(req.user.id);
  res.json({ ok: true, ...data, completionRewardClaimed, ...(reward ? { reward } : {}) });
});

/**
 * After a save: pay the invite reward and the 100% reward if this save is
 * what earned them. `reward` in the reply lets the app say so at once.
 */
async function afterProfileSave(userId) {
  await referralService.rewardIfReady(userId);
  return profileRewardService.rewardIfComplete(userId);
}
const updateProfile = asyncHandler(async (req, res) => {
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
    link,
  } = req.body;
  await profileService.upsertProfile(req.user.id, {
    link,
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
  });
  // Name and age may be what completes an invited member's profile.
  const reward = await afterProfileSave(req.user.id);
  res.json({ ok: true, ...(reward ? { reward } : {}) });
});
const getVerificationPose = asyncHandler(async (req, res) => {
  const pose = await profileService.issueVerificationPose(req.user.id);
  res.json({ ok: true, pose });
});
const submitVerification = asyncHandler(async (req, res) => {
  const { selfieUrl } = req.body;
  if (!selfieUrl || typeof selfieUrl !== "string")
    throw new ApiError(400, "selfieUrl is required");
  await profileService.submitVerification(req.user.id, selfieUrl);
  res.json({ ok: true });
});
const updatePhotos = asyncHandler(async (req, res) => {
  const { photos } = req.body;
  if (!Array.isArray(photos))
    throw new ApiError(400, "photos must be an array of URLs");
  // Only web addresses are kept. A blob:/file:// link from the member's own
  // phone or browser opens nowhere else, so saving one gives a profile a
  // picture nobody can see. Older saves that hold such a link are cleaned
  // up the next time the member saves.
  const usable = photos
    .filter((url) => typeof url === "string" && url.length <= 1000 && /^https?:\/\//i.test(url))
    .slice(0, 10);
  await profileService.replacePhotos(req.user.id, usable);
  // A photo may be what completes an invited member's profile.
  const reward = await afterProfileSave(req.user.id);
  res.json({ ok: true, ...(reward ? { reward } : {}) });
});
const uploadPhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "No photo file was received");
  const apiBase = /localhost|127\.0\.0\.1/.test(env.apiUrl || "") ? `${req.get("x-forwarded-proto") || req.protocol}://${req.get("host")}` : env.apiUrl;
  const publicUrl = `${apiBase}/uploads/photos/${req.file.filename}`;
  res.json({ ok: true, url: publicUrl });
});
const updateVibes = asyncHandler(async (req, res) => {
  const { vibes } = req.body;
  if (!Array.isArray(vibes)) throw new ApiError(400, "vibes must be an array");
  await profileService.replaceVibes(req.user.id, vibes);
  res.json({ ok: true });
});
const updateIntent = asyncHandler(async (req, res) => {
  const { intent, timeline, children, family, relocation } = req.body;
  await profileService.upsertIntent(req.user.id, {
    intent,
    timeline,
    children,
    family,
    relocation,
  });
  const reward = await profileRewardService.rewardIfComplete(req.user.id);
  res.json({ ok: true, ...(reward ? { reward } : {}) });
});
const updatePreferences = asyncHandler(async (req, res) => {
  await profileService.upsertPreferences(req.user.id, req.body);
  res.json({ ok: true });
});
const updateExperienceMode = asyncHandler(async (req, res) => {
  const { mode } = req.body;
  if (!["seeking", "couple"].includes(mode))
    throw new ApiError(400, 'mode must be "seeking" or "couple"');
  await profileService.setExperienceMode(req.user.id, mode);
  res.json({ ok: true });
});
const completeOnboarding = asyncHandler(async (req, res) => {
  await profileService.markOnboardingComplete(req.user.id);
  res.json({ ok: true });
});
const getDailyPicks = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  const dailyPicksService = require("../services/dailyPicksService");
  const result = await dailyPicksService.forMember(req.user.id);
  res.json({ ok: true, ...result });
});

/** "Download my data": your account as one JSON file. */
const exportMyData = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const data = await require("../services/dataExportService").exportFor(req.user.id);
  res.set("Content-Disposition", 'attachment; filename="apnajoda-my-data.json"');
  res.json(data);
});

const getReferrals = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, ...(await referralService.summaryFor(req.user.id)) });
});

const discoverMatches = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  const limit = Math.min(50, Number(req.query.limit) || 20);
  const matches = await profileService.findMatches(req.user.id, limit, String(req.query.filter || "all"));
  res.json({ ok: true, matches });
});
/** The members whose boost is running now, for the Home row. */
const boostedMembers = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const matches = await profileService.findBoostedMembers(req.user.id, limit);
  res.json({ ok: true, matches });
});
/** My Rashi, Nakshatra, Manglik and (Premium) the lowest Gun score to show. */
const updateKundli = asyncHandler(async (req, res) => {
  res.json({ ok: true, kundli: await profileService.saveKundli(req.user.id, req.body || {}) });
});

/** The Gun Milan with one person. */
const getKundli = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await profileService.kundliWith(req.user.id, String(req.params.userId))) });
});

const setLink = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await profileService.setLink(req.user.id, req.body?.link, req.body?.title)) });
});

const setMessageFrom = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await profileService.setMessageFrom(req.user.id, req.body?.messageFrom)) });
});

const changeUsername = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await profileService.changeUsername(req.user.id, req.body?.username)) });
});

module.exports = {
  setMessageFrom,
  setLink,
  changeUsername,
  updateKundli,
  getKundli,
  exportMyData,
  getReferrals,
  getDailyPicks,
  getMyProfile,
  updateProfile,
  submitVerification,
  getVerificationPose,
  updatePhotos,
  uploadPhoto,
  updateVibes,
  updateIntent,
  updatePreferences,
  updateExperienceMode,
  completeOnboarding,
  discoverMatches,
  boostedMembers,
};
