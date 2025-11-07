const mongoose = require('mongoose');

const storySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    mediaType: {
      type: String,
      enum: ['image', 'video'],
      required: true,
    },
    mediaUrl: {
      type: String,
      required: true,
    },
    mediaCloudinaryId: {
      type: String,
      required: true,
    },
    thumbnail: {
      type: String, // For video thumbnails
    },
    duration: {
      type: Number, // Video duration in seconds (max 120)
      default: 0,
    },
    link: {
      url: {
        type: String,
        trim: true,
      },
      title: {
        type: String,
        trim: true,
      },
    },
    caption: {
      type: String,
      maxlength: [200, 'Caption cannot be more than 200 characters'],
      trim: true,
    },
    backgroundColor: {
      type: String,
      default: '#000000', // For text-only stories
    },
    views: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        viewedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours from now
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster queries
storySchema.index({ user: 1, expiresAt: 1 });
storySchema.index({ expiresAt: 1 });

// Virtual for view count
storySchema.virtual('viewCount').get(function () {
  return this.views.length;
});

// Method to check if story is expired
storySchema.methods.isExpired = function () {
  return new Date() > this.expiresAt;
};

// Method to add a view
storySchema.methods.addView = async function (userId) {
  // Check if user already viewed
  const alreadyViewed = this.views.some(
    (view) => view.user.toString() === userId.toString()
  );

  if (!alreadyViewed) {
    this.views.push({ user: userId, viewedAt: new Date() });
    await this.save();
  }
  return this;
};

// Static method to get active stories
storySchema.statics.getActiveStories = function () {
  return this.find({
    isActive: true,
    expiresAt: { $gt: new Date() },
  })
    .populate('user', 'name avatar')
    .sort({ createdAt: -1 });
};

// Static method to get user's active stories
storySchema.statics.getUserStories = function (userId) {
  return this.find({
    user: userId,
    isActive: true,
    expiresAt: { $gt: new Date() },
  })
    .populate('user', 'name avatar')
    .populate('views.user', 'name avatar')
    .sort({ createdAt: -1 });
};

// Automatically delete expired stories (run periodically)
storySchema.statics.deleteExpiredStories = async function () {
  // First, find all expired stories to get their Cloudinary IDs
  const expiredStories = await this.find({
    expiresAt: { $lte: new Date() },
  });

  // Delete from Cloudinary
  const cloudinary = require('cloudinary').v2;
  let cloudinaryDeleteCount = 0;
  
  for (const story of expiredStories) {
    try {
      // Delete media from Cloudinary
      if (story.mediaCloudinaryId) {
        await cloudinary.uploader.destroy(story.mediaCloudinaryId, {
          resource_type: story.mediaType === 'video' ? 'video' : 'image'
        });
        cloudinaryDeleteCount++;
      }
    } catch (error) {
      console.error(`Error deleting story ${story._id} from Cloudinary:`, error.message);
      // Continue with next story even if one fails
    }
  }

  // Delete from database
  const result = await this.deleteMany({
    expiresAt: { $lte: new Date() },
  });

  console.log(`✓ Deleted ${result.deletedCount} expired stories from database`);
  console.log(`✓ Deleted ${cloudinaryDeleteCount} media files from Cloudinary`);

  return {
    deletedCount: result.deletedCount,
    cloudinaryDeleteCount: cloudinaryDeleteCount,
  };
};

module.exports = mongoose.model('Story', storySchema);
