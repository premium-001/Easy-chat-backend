const express = require('express');
const router = express.Router();
const { upload } = require('../middleware/upload');
const { protect } = require('../middleware/auth');
const {
  sendMessage,
  getMessages,
  getConversations,
  deleteMessage,
  deleteMessageForMe,
  deleteMessageForEveryone,
} = require('../controllers/chatController');

// All routes are protected
router.use(protect);

// Send message (with optional image or video)
router.post('/send', upload.any(), sendMessage);

// Get messages with a specific user
router.get('/:userId', getMessages);

// Get all conversations
router.get('/conversations/list', getConversations);

// Delete message for me
router.delete('/:messageId/delete-for-me', deleteMessageForMe);

// Delete message for everyone
router.delete('/:messageId/delete-for-everyone', deleteMessageForEveryone);

// Delete message (legacy)
router.delete('/:messageId', deleteMessage);

module.exports = router;
