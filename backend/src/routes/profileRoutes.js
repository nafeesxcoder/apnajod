const express = require("express");
const profileController = require("../controllers/profileController");
const { requireAuth } = require("../middleware/auth");
const upload = require("../middleware/upload");
const router = express.Router();
router.use(requireAuth);
router.get("/me", profileController.getMyProfile);
router.get("/discover", profileController.discoverMatches);
router.get("/boosted", profileController.boostedMembers);
router.get("/daily-picks", profileController.getDailyPicks);
router.get("/referrals", profileController.getReferrals);
router.get("/me/export", profileController.exportMyData);
router.put("/profile", profileController.updateProfile);
router.put("/photos", profileController.updatePhotos);
router.put("/username", profileController.changeUsername);
router.put("/link", profileController.setLink);
router.put("/message-from", profileController.setMessageFrom);
router.post("/verify/pose", profileController.getVerificationPose);
router.post("/verify", profileController.submitVerification);
router.post(
  "/upload-photo",
  upload.single("photo"),
  profileController.uploadPhoto,
);
router.put("/vibes", profileController.updateVibes);
router.put("/intent", profileController.updateIntent);
router.put("/preferences", profileController.updatePreferences);
router.put("/kundli", profileController.updateKundli);
router.get("/kundli/:userId", profileController.getKundli);
router.put("/mode", profileController.updateExperienceMode);
router.post("/complete", profileController.completeOnboarding);
module.exports = router;
