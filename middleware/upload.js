const multer = require('multer');
const sharp = require('sharp');

// Configure multer to use memory storage
const storage = multer.memoryStorage();

// File filter to accept images, videos, and audio
const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/') || file.mimetype.startsWith('audio/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image, video, and audio files are allowed!'), false);
  }
};

// Multer upload configuration
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 50 * 1024 * 1024, // 50MB for videos
  },
});

/**
 * Process image with Sharp
 * @param {Buffer} buffer - Image buffer from multer
 * @param {Object} options - Processing options
 * @returns {Promise<Buffer>} - Processed image buffer
 */
const processImage = async (buffer, options = {}) => {
  const {
    width = 1200,
    height = 1200,
    quality = 80,
    format = 'jpeg',
  } = options;

  try {
    const processedBuffer = await sharp(buffer)
      .resize(width, height, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toFormat(format, { quality })
      .toBuffer();

    return processedBuffer;
  } catch (error) {
    throw new Error(`Image processing failed: ${error.message}`);
  }
};

/**
 * Create thumbnail from image buffer
 * @param {Buffer} buffer - Image buffer
 * @returns {Promise<Buffer>} - Thumbnail buffer
 */
const createThumbnail = async (buffer) => {
  try {
    const thumbnail = await sharp(buffer)
      .resize(300, 300, {
        fit: 'cover',
      })
      .toFormat('jpeg', { quality: 70 })
      .toBuffer();

    return thumbnail;
  } catch (error) {
    throw new Error(`Thumbnail creation failed: ${error.message}`);
  }
};

module.exports = {
  upload,
  processImage,
  createThumbnail,
};
