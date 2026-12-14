const asyncHandler = require("../utils/asyncHandler");
const adminService = require("../services/adminService");
const growthService = require("../services/growthService");
const profileRewardService = require("../services/profileRewardService");
const { ApiError } = require("../middleware/errorHandler");

const getStats = asyncHandler(async (req, res) => {
  const stats = await adminService.getDashboardStats();
  res.json({ ok: true, stats });
});

const getGrowth = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const growth = await growthService.getGrowth({ days: req.query.days });
  res.json({ ok: true, growth });
});

const getUsers = asyncHandler(async (req, res) => {
  const users = await adminService.listUsers(req.query.q || "", 200, String(req.query.filter || "all"));
  res.json({ ok: true, users });
});

const updateUserRole = asyncHandler(async (req, res) => {
  if (!req.body.role) throw new ApiError(400, "role is required");
  await adminService.setUserRole(req.params.id, req.body.role);
  res.json({ ok: true });
});

const banUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) throw new ApiError(400, "You cannot suspend your own account.");
  const userService = require("../services/userService");
  const target = await userService.findUserById(req.params.id);
  if (!target) throw new ApiError(404, "User not found");
  if (target.role === "admin") throw new ApiError(400, "Remove admin access before suspending this account.");
  // Optional: the hours it lasts (1 hour to 1 year). Left out, it lasts until an admin restores it.
  const { parseSuspendHours } = require("../utils/suspension");
  const picked = parseSuspendHours(req.body?.hours);
  if (!picked.ok) throw new ApiError(400, "Choose 1 hour to 1 year, or leave it until you restore the account.");
  await adminService.setAccountStatus(req.params.id, "suspended", picked.hours);
  res.json({ ok: true, hours: picked.hours });
});

const unbanUser = asyncHandler(async (req, res) => {
  await adminService.setAccountStatus(req.params.id, "active");
  res.json({ ok: true });
});

// Free passes: an admin gives a member Plus, Pro or Everything for a while.
const passService = require("../services/passService");
const { PASS_PLANS, PASS_MONTHS } = require("../config/passes");

const getPass = asyncHandler(async (req, res) => {
  res.json({ ok: true, pass: await passService.getPass(req.params.id) });
});

const givePass = asyncHandler(async (req, res) => {
  const { plan, months } = req.body || {};
  if (!Object.prototype.hasOwnProperty.call(PASS_PLANS, plan)) {
    throw new ApiError(400, "Choose Plus, Pro or Everything.");
  }
  if (!PASS_MONTHS.includes(Number(months))) {
    throw new ApiError(400, "Choose 1 month, 3 months or 1 year.");
  }
  const userService = require("../services/userService");
  const target = await userService.findUserById(req.params.id);
  if (!target) throw new ApiError(404, "User not found");
  await passService.givePass(req.user.id, req.params.id, plan, Number(months));
  res.json({ ok: true, pass: await passService.getPass(req.params.id) });
});

const deletePass = asyncHandler(async (req, res) => {
  await passService.revokePass(req.params.id);
  res.json({ ok: true, pass: null });
});

// Coins: an admin gives a member as many game coins as they like, or takes some back.
const coinService = require("../services/coinService");

const getCoins = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await coinService.adminView(req.params.id)) });
});

const giveCoins = asyncHandler(async (req, res) => {
  const amount = Number((req.body || {}).amount);
  if (!Number.isInteger(amount) || amount === 0) throw new ApiError(400, "Enter a whole number of coins.");
  const userService = require("../services/userService");
  const target = await userService.findUserById(req.params.id);
  if (!target) throw new ApiError(404, "User not found");
  const result = await coinService.adminAdjust(req.user.id, req.params.id, amount);
  res.json({ ok: true, ...result, ...(await coinService.adminView(req.params.id)) });
});

const dailyQuestionService = require("../services/dailyQuestionService");

const getQuestions = asyncHandler(async (req, res) => {
  const questions = await dailyQuestionService.listAll();
  res.json({ ok: true, questions });
});

const createQuestion = asyncHandler(async (req, res) => {
  await dailyQuestionService.create(req.body?.question, req.body?.options);
  res.json({ ok: true });
});

const setQuestionActive = asyncHandler(async (req, res) => {
  await dailyQuestionService.setActive(req.params.id, req.body?.active === true);
  res.json({ ok: true });
});

const getVerifications = asyncHandler(async (req, res) => {
  const queue = await adminService.listPendingVerifications();
  res.json({ ok: true, queue });
});

const approveVerification = asyncHandler(async (req, res) => {
  await adminService.setVerificationStatus(req.params.id, "approved");
  // An approved selfie is often the last step to 100% - the member is told
  // by push, since they are not the one in the app right now.
  await profileRewardService.rewardIfComplete(req.params.id);
  res.json({ ok: true });
});

const rejectVerification = asyncHandler(async (req, res) => {
  await adminService.setVerificationStatus(req.params.id, "rejected");
  res.json({ ok: true });
});

const getReports = asyncHandler(async (req, res) => {
  const reports = await adminService.listOpenReports();
  res.json({ ok: true, reports });
});

const resolveReport = asyncHandler(async (req, res) => {
  const action = ["dismiss", "dismissed"].includes(req.body.action) ? "dismissed" : "actioned";
  await adminService.resolveReportsAbout(req.params.id, action);
  res.json({ ok: true });
});

// A reported post: remove it (and tell its owner), or keep it.
const removePost = asyncHandler(async (req, res) => {
  const postService = require("../services/postService");
  try {
    await postService.removePostByAdmin(req.params.id);
  } catch (error) {
    throw new ApiError(error.status || 500, error.message);
  }
  res.json({ ok: true });
});

const keepPost = asyncHandler(async (req, res) => {
  const postService = require("../services/postService");
  res.json(await postService.keepPostByAdmin(req.params.id));
});

const getAppeals = asyncHandler(async (req, res) => {
  const appealService = require("../services/appealService");
  const appeals = await appealService.listOpenAppeals();
  res.json({ ok: true, appeals });
});

const resolveAppeal = asyncHandler(async (req, res) => {
  const appealService = require("../services/appealService");
  try {
    await appealService.resolveAppeal(req.params.id, req.body?.action);
  } catch (error) {
    throw new ApiError(error.status || 500, error.message);
  }
  res.json({ ok: true });
});

// Festival themes on the whole app.
const festivalError = (error) => new ApiError(error.status || 500, error.message);

const getFestivals = asyncHandler(async (req, res) => {
  const festivalService = require("../services/festivalService");
  res.json({ ok: true, ...(await festivalService.listForAdmin()) });
});

const scheduleFestival = asyncHandler(async (req, res) => {
  const festivalService = require("../services/festivalService");
  try {
    res.json({ ok: true, ...(await festivalService.schedule(req.user.id, req.body || {})) });
  } catch (error) {
    throw festivalError(error);
  }
});

const stopFestival = asyncHandler(async (req, res) => {
  const festivalService = require("../services/festivalService");
  res.json({ ok: true, ...(await festivalService.stop()) });
});

const pushFestival = asyncHandler(async (req, res) => {
  const festivalService = require("../services/festivalService");
  try {
    res.json({ ok: true, ...(await festivalService.sendGreetingPush(req.body?.message)) });
  } catch (error) {
    throw festivalError(error);
  }
});

const cancelFestival = asyncHandler(async (req, res) => {
  const festivalService = require("../services/festivalService");
  try {
    res.json({ ok: true, ...(await festivalService.cancel(req.params.id)) });
  } catch (error) {
    throw festivalError(error);
  }
});

// Coupons and the offer popup.
const serviceError = (error) => new ApiError(error.status || 500, error.message);

const getCoupons = asyncHandler(async (req, res) => {
  res.json({ ok: true, coupons: await require("../services/couponService").list() });
});

const createCoupon = asyncHandler(async (req, res) => {
  try {
    res.json({ ok: true, ...(await require("../services/couponService").create(req.user.id, req.body || {})) });
  } catch (error) {
    throw serviceError(error);
  }
});

const deleteCoupon = asyncHandler(async (req, res) => {
  try {
    res.json({ ok: true, ...(await require("../services/couponService").remove(req.params.id)) });
  } catch (error) {
    throw serviceError(error);
  }
});

const updateCoupon = asyncHandler(async (req, res) => {
  try {
    res.json({ ok: true, ...(await require("../services/couponService").update(req.params.id, req.body || {})) });
  } catch (error) {
    throw serviceError(error);
  }
});

const getPromo = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/promoService").listForAdmin()) });
});

const publishPromo = asyncHandler(async (req, res) => {
  try {
    res.json({ ok: true, ...(await require("../services/promoService").publish(req.body || {})) });
  } catch (error) {
    throw serviceError(error);
  }
});

const stopPromo = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/promoService").stop()) });
});

const updateAdminPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) throw new ApiError(400, "Current and new password are required");
  if (newPassword.length < 6) throw new ApiError(400, "New password must be at least 6 characters");
  const userService = require("../services/userService");
  const user = await userService.findUserById(req.user.id);
  if (!user || !(await userService.verifyPassword(user, currentPassword))) throw new ApiError(401, "Current password is incorrect");
  await userService.setPassword(user.id, newPassword);
  res.json({ ok: true, message: "Password updated successfully" });
});

const forgotAdminPassword = asyncHandler(async (req, res) => {
  const { phone } = req.body;
  if (!phone) throw new ApiError(400, "Registered phone number is required");
  const userService = require("../services/userService");
  const otpService = require("../services/otpService");
  const { normalizeIndianPhone } = require("../utils/otp");
  const user = await userService.findUserByPhone(normalizeIndianPhone(phone) || phone);
  if (!user || user.role !== "admin") return res.json({ ok: true, message: "If this is a registered admin phone, an OTP has been sent." });
  await otpService.requestOtp({ channel: "phone", identifier: user.phone, purpose: "password_reset" });
  res.json({ ok: true, message: "If this is a registered admin phone, an OTP has been sent." });
});

const resetAdminPassword = asyncHandler(async (req, res) => {
  const { phone, code, newPassword } = req.body;
  if (!phone || !code || !newPassword) throw new ApiError(400, "Phone, code, and new password are required");
  if (newPassword.length < 6) throw new ApiError(400, "New password must be at least 6 characters");
  const userService = require("../services/userService");
  const otpService = require("../services/otpService");
  const sessionService = require("../services/sessionService");
  const { normalizeIndianPhone } = require("../utils/otp");
  const user = await userService.findUserByPhone(normalizeIndianPhone(phone) || phone);
  if (!user || user.role !== "admin") throw new ApiError(400, "Invalid request");
  await otpService.verifyOtp({ channel: "phone", identifier: user.phone, code, purpose: "password_reset" });
  await userService.setPassword(user.id, newPassword, { mustChange: false });
  await sessionService.revokeAllSessions(user.id);
  res.json({ ok: true, message: "Password reset successfully. You can now log in." });
});

// Plans and boost packs: price, title, on sale, Play product id.
const getPlans = asyncHandler(async (req, res) => {
  res.json({ ok: true, plans: await require("../services/planAdminService").list() });
});

const updatePlan = asyncHandler(async (req, res) => {
  try {
    res.json({ ok: true, ...(await require("../services/planAdminService").update(req.params.code, req.body || {})) });
  } catch (error) {
    throw serviceError(error);
  }
});

// Authenticator app for the admin's sign-in (two-step verification).
const authenticatorStatus = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/twoFactorService").authenticatorStatus(req.user.id)) });
});

const startAuthenticatorSetup = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/twoFactorService").startAuthenticatorSetup(req.user.id)) });
});

const confirmAuthenticatorSetup = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/twoFactorService").confirmAuthenticatorSetup(req.user.id, req.body?.code)) });
});

const disableAuthenticator = asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await require("../services/twoFactorService").disableAuthenticator(req.user.id, req.body?.code)) });
});

const createDemoUser = asyncHandler(async (req, res) => {
  const userService = require("../services/userService");
  res.json({ ok: true, user: await userService.createDemoUser(req.body || {}) });
});

const listDemoUsers = asyncHandler(async (req, res) => {
  const userService = require("../services/userService");
  res.json({ ok: true, users: await userService.listDemoUsers() });
});

const deleteDemoUser = asyncHandler(async (req, res) => {
  const userService = require("../services/userService");
  res.json(await userService.deleteDemoUser(req.params.id));
});

module.exports = {
  deleteCoupon,
  authenticatorStatus,
  startAuthenticatorSetup,
  confirmAuthenticatorSetup,
  disableAuthenticator,
  createDemoUser,
  listDemoUsers,
  deleteDemoUser,
  getPlans,
  updatePlan,
  getQuestions,
  createQuestion,
  setQuestionActive,
  getStats, getGrowth, getUsers, updateUserRole, banUser, unbanUser, getPass, givePass, deletePass, getCoins, giveCoins, getVerifications, approveVerification, rejectVerification, getReports, resolveReport, removePost, keepPost, getAppeals, resolveAppeal, getFestivals, scheduleFestival, stopFestival, cancelFestival, pushFestival,
  getCoupons, createCoupon, updateCoupon, getPromo, publishPromo, stopPromo, updateAdminPassword, forgotAdminPassword, resetAdminPassword
};
