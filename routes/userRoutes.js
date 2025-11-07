const express = require('express');
const router = express.Router();
const { upload } = require('../middleware/upload');
const { protect } = require('../middleware/auth');
const {
  createUser,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  getUsersWithLastMessage,
  blockUser,
  unblockUser,
} = require('../controllers/userController');

// Create user (with optional avatar)
router.post('/', upload.single('avatar'), createUser);

// All routes require authentication
router.use(protect);

// Get all users with last message and unread count
router.get('/with-messages', getUsersWithLastMessage);

// Get all users (protected - requires authentication)
router.get('/', getAllUsers);

// Get current user profile
router.get('/me/profile', (req, res) => {
  res.json({
    success: true,
    data: req.user,
  });
});

// Update current user profile
router.put('/me/profile', upload.single('avatar'), updateUser);
router.put('/me/profile', protect, upload.single('avatar'), updateUser);

// Get single user (protected)
router.get('/:id', protect, getUserById);

// Update user (with optional avatar, protected)
router.put('/:id', protect, upload.single('avatar'), updateUser);

// Delete user (protected)
router.delete('/:id', protect, deleteUser);

// Block/Unblock user
router.post('/:userId/block', blockUser);
router.delete('/:userId/block', unblockUser);

module.exports = router;
