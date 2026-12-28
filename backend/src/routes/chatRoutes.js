const express = require('express');
const chatController = require('../controllers/chatController');
const { requireAuth } = require('../middleware/auth');
const chatUpload = require('../middleware/chatUpload');
const { readReplyKey } = require('../services/chatReplyKey');

const rateLimit = require('express-rate-limit');

const gifLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `gif:${req.user?.id || req.ip}`,
  message: { error: 'Too many GIF searches. Please wait a moment.' },
});

const replyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  // By member, from the key: many phones can share one mobile network address.
  keyGenerator: (req) => `push-reply:${readReplyKey(req.body?.key)?.userId || req.ip}`,
  message: { error: 'Too many replies. Please wait a moment.' },
});

const router = express.Router();

// Before sign-in on purpose: a notification's Reply box sends the key from the chat push.
router.post('/reply-from-push', replyLimiter, chatController.replyFromPush);

router.use(requireAuth);

router.get('/gifs/status', chatController.gifStatus);
router.get('/gifs', gifLimiter, chatController.searchGifs);
// Declared before the /:conversationId routes so it is not captured by them.
router.get('/presence', chatController.presenceFor);
router.get('/conversations', chatController.listConversations);
router.get('/games/know-me-questions', chatController.knowMeSetup);
router.get('/games/:gameId', chatController.getGame);
router.post('/games/:gameId/move', chatController.playGame);
router.post('/:conversationId/games', chatController.startGame);
router.get('/:conversationId/messages', chatController.getMessages);
router.get('/:conversationId/icebreakers', chatController.getIcebreakers);
router.post('/:conversationId/messages', chatController.postMessage);
router.post('/:conversationId/date-proposal', chatController.postDateProposal);
router.put('/date-proposal/status', chatController.putDatePlanStatus);
router.post('/date-proposal/checkin', chatController.postDateCheckIn);
router.post('/:conversationId/location', chatController.postLocation);
router.post('/:conversationId/location/:messageId/live', chatController.putLiveLocation);
router.post('/:conversationId/location/:messageId/stop', chatController.postStopLiveLocation);
router.get('/:conversationId/presence', chatController.getPresence);
router.get('/:conversationId/streak', chatController.getStreak);
router.post('/:conversationId/typing', chatController.postTyping);
router.post('/:conversationId/screenshot', chatController.postScreenshot);
router.put('/:conversationId/messages/:messageId', chatController.putEditMessage);
router.delete('/:conversationId/messages/:messageId', chatController.deleteMessageHandler);
router.put('/:conversationId/messages/:messageId/state', chatController.putMessageState);
router.post('/:conversationId/clear', chatController.clearConversation);
router.post('/:conversationId/messages/:messageId/vote', chatController.postPollVote);
router.get('/:conversationId/settings', chatController.getSettingsHandler);
router.put('/:conversationId/settings', chatController.putSettingsHandler);
router.post('/upload', chatUpload.single('file'), chatController.uploadMedia);

module.exports = router;