const Image = require('../models/Image');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const { processImage, createThumbnail } = require('../middleware/upload');

/**
 * @desc    Upload new image
 * @route   POST /api/images/upload
 * @access  Public
 */
exports.uploadImage = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please upload an image file',
      });
    }

    const { title, description, tags, uploadedBy } = req.body;

    // Process the image
    const processedBuffer = await processImage(req.file.buffer);

    // Create thumbnail
    const thumbnailBuffer = await createThumbnail(req.file.buffer);

    // Upload to Cloudinary
    const [imageResult, thumbnailResult] = await Promise.all([
      uploadToCloudinary(processedBuffer, 'mobile-app/images'),
      uploadToCloudinary(thumbnailBuffer, 'mobile-app/thumbnails'),
    ]);

    // Parse tags if it's a string
    let parsedTags = [];
    if (tags) {
      parsedTags = typeof tags === 'string' ? tags.split(',').map(tag => tag.trim()) : tags;
    }

    // Create image document
    const image = await Image.create({
      title: title || 'Untitled',
      description: description || '',
      imageUrl: imageResult.secure_url,
      thumbnailUrl: thumbnailResult.secure_url,
      cloudinaryId: imageResult.public_id,
      cloudinaryThumbnailId: thumbnailResult.public_id,
      fileSize: imageResult.bytes,
      format: imageResult.format,
      width: imageResult.width,
      height: imageResult.height,
      tags: parsedTags,
      uploadedBy: uploadedBy || 'anonymous',
    });

    res.status(201).json({
      success: true,
      message: 'Image uploaded successfully',
      data: image,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all images
 * @route   GET /api/images
 * @access  Public
 */
exports.getAllImages = async (req, res, next) => {
  try {
    const { page = 1, limit = 10, tags, search } = req.query;

    const query = {};

    // Filter by tags
    if (tags) {
      const tagArray = tags.split(',').map(tag => tag.trim());
      query.tags = { $in: tagArray };
    }

    // Search in title and description
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const images = await Image.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec();

    const count = await Image.countDocuments(query);

    res.status(200).json({
      success: true,
      data: images,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
      totalImages: count,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single image
 * @route   GET /api/images/:id
 * @access  Public
 */
exports.getImageById = async (req, res, next) => {
  try {
    const image = await Image.findById(req.params.id);

    if (!image) {
      return res.status(404).json({
        success: false,
        message: 'Image not found',
      });
    }

    res.status(200).json({
      success: true,
      data: image,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update image details
 * @route   PUT /api/images/:id
 * @access  Public
 */
exports.updateImage = async (req, res, next) => {
  try {
    const { title, description, tags } = req.body;

    let image = await Image.findById(req.params.id);

    if (!image) {
      return res.status(404).json({
        success: false,
        message: 'Image not found',
      });
    }

    // Update fields
    if (title) image.title = title;
    if (description) image.description = description;
    if (tags) {
      image.tags = typeof tags === 'string' ? tags.split(',').map(tag => tag.trim()) : tags;
    }

    await image.save();

    res.status(200).json({
      success: true,
      message: 'Image updated successfully',
      data: image,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete image
 * @route   DELETE /api/images/:id
 * @access  Public
 */
exports.deleteImage = async (req, res, next) => {
  try {
    const image = await Image.findById(req.params.id);

    if (!image) {
      return res.status(404).json({
        success: false,
        message: 'Image not found',
      });
    }

    // Delete from Cloudinary
    await Promise.all([
      deleteFromCloudinary(image.cloudinaryId),
      image.cloudinaryThumbnailId && deleteFromCloudinary(image.cloudinaryThumbnailId),
    ]);

    // Delete from database
    await image.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Image deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
