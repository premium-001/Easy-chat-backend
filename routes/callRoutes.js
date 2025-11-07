const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getCallHistory,
  createCallHistory,
  deleteCallHistory,
  clearCallHistory,
} = require('../controllers/callController');

// All routes are protected
router.use(protect);

// Call history routes
router.get('/history', getCallHistory);
router.post('/history', createCallHistory);
router.delete('/history/:callId', deleteCallHistory);
router.delete('/history', clearCallHistory);

module.exports = router;
