const express = require('express');
const router = express.Router();
const {
  register,
  login,
} = require('../controllers/authController');
const { upload } = require('../middleware/upload');

// Register new user with optional avatar upload
router.post('/register', upload.single('avatar'), register);

// Login user
router.post('/login', login);

module.exports = router;
