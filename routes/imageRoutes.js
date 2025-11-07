const express = require('express');
const router = express.Router();
const { upload } = require('../middleware/upload');
const {
  uploadImage,
  getAllImages,
  getImageById,
  updateImage,
  deleteImage,
} = require('../controllers/imageController');

// Upload image
router.post('/upload', upload.single('image'), uploadImage);

// Get all images
router.get('/', getAllImages);

// Get single image
router.get('/:id', getImageById);

// Update image details
router.put('/:id', updateImage);

// Delete image
router.delete('/:id', deleteImage);

module.exports = router;
