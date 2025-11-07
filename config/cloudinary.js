const cloudinary = require('cloudinary').v2;

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Upload image/video buffer to Cloudinary
 * @param {Buffer} buffer - Image/Video buffer
 * @param {string} folder - Cloudinary folder name
 * @param {Object} customOptions - Custom upload options
 * @returns {Promise<Object>} - Upload result
 */
const uploadToCloudinary = (buffer, folder = 'mobile-app', customOptions = {}) => {
  return new Promise((resolve, reject) => {
    const defaultOptions = {
      folder: folder,
      resource_type: 'auto',
      chunk_size: 6000000, // 6MB chunks for faster upload
    };

    // Add transformations based on media type
    if (customOptions.resource_type === 'video') {
      // Video optimization for faster upload
      defaultOptions.quality = 'auto:low'; // Lower quality for faster processing
      defaultOptions.eager = [
        { width: 720, height: 1280, crop: 'limit', quality: 'auto:low' }
      ];
      defaultOptions.eager_async = true; // Process in background
    } else {
      // Image transformations
      defaultOptions.transformation = [
        { width: 1200, height: 1200, crop: 'limit' },
        { quality: 'auto:good' },
        { fetch_format: 'auto' }
      ];
    }

    // Merge custom options with defaults
    const uploadOptions = { ...defaultOptions, ...customOptions };

    const uploadStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      }
    );
    uploadStream.end(buffer);
  });
};

/**
 * Delete image from Cloudinary
 * @param {string} publicId - Cloudinary public ID
 * @returns {Promise<Object>} - Delete result
 */
const deleteFromCloudinary = async (publicId) => {
  try {
    const result = await cloudinary.uploader.destroy(publicId);
    return result;
  } catch (error) {
    throw error;
  }
};

module.exports = {
  cloudinary,
  uploadToCloudinary,
  deleteFromCloudinary,
};
