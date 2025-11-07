const mongoose = require('mongoose');

const imageSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Please provide a title'],
      trim: true,
      maxlength: [100, 'Title cannot be more than 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot be more than 500 characters'],
    },
    imageUrl: {
      type: String,
      required: [true, 'Image URL is required'],
    },
    thumbnailUrl: {
      type: String,
    },
    cloudinaryId: {
      type: String,
      required: [true, 'Cloudinary ID is required'],
    },
    cloudinaryThumbnailId: {
      type: String,
    },
    fileSize: {
      type: Number,
    },
    format: {
      type: String,
    },
    width: {
      type: Number,
    },
    height: {
      type: Number,
    },
    tags: [{
      type: String,
      trim: true,
    }],
    uploadedBy: {
      type: String,
      default: 'anonymous',
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster queries
imageSchema.index({ createdAt: -1 });
imageSchema.index({ tags: 1 });

module.exports = mongoose.model('Image', imageSchema);
