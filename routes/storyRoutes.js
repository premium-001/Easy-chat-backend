const express = require('express');
const router = express.Router();
const {
  createStory,
  getAllStories,
  getMyStories,
  getUserStories,
  addStoryView,
  getStoryViewers,
  deleteStory,
  cleanupExpiredStories,
} = require('../controllers/storyController');
const { protect } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

// All routes are protected
router.use(protect);

// Story CRUD operations
router.post('/', upload.single('media'), createStory);
router.get('/', getAllStories);
router.get('/my-stories', getMyStories);
router.get('/user/:userId', getUserStories);

// Story interactions
router.post('/:storyId/view', addStoryView);
router.get('/:storyId/viewers', getStoryViewers);

// Story deletion
router.delete('/:storyId', deleteStory);

// Cleanup (can be called by cron job or admin)
router.delete('/cleanup/expired', cleanupExpiredStories);

module.exports = router;
