const Story = require('../models/Story');
const User = require('../models/User');
const { uploadToCloudinary, cloudinary } = require('../config/cloudinary');
const { processImage, createThumbnail } = require('../middleware/upload');

// @desc    Create a new story
// @route   POST /api/stories
// @access  Private
exports.createStory = async (req, res) => {
  try {
    const userId = req.user._id;

    // Check if file was uploaded
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a media file (image or video)',
      });
    }

    const { mediaType, duration, link, caption, backgroundColor } = req.body;

    // Validate media type
    if (!mediaType || !['image', 'video'].includes(mediaType)) {
      return res.status(400).json({
        success: false,
        message: 'Media type must be either image or video',
      });
    }

    // Validate video duration (max 2 minutes = 120 seconds)
    if (mediaType === 'video' && duration && parseInt(duration) > 120) {
      return res.status(400).json({
        success: false,
        message: 'Video duration cannot exceed 2 minutes',
      });
    }

    let mediaUrl, mediaCloudinaryId, thumbnailUrl;

    if (mediaType === 'image') {
      // Process and upload image
      const processedBuffer = await processImage(req.file.buffer, {
        width: 1080,
        height: 1920,
        quality: 85,
      });
      
      const imageResult = await uploadToCloudinary(processedBuffer, 'mobile-app/stories');
      mediaUrl = imageResult.secure_url;
      mediaCloudinaryId = imageResult.public_id;
    } else if (mediaType === 'video') {
      // Upload video directly (no processing)
      const videoResult = await uploadToCloudinary(req.file.buffer, 'mobile-app/stories', 'video');
      mediaUrl = videoResult.secure_url;
      mediaCloudinaryId = videoResult.public_id;
      
      // Cloudinary automatically generates video thumbnail
      thumbnailUrl = videoResult.secure_url.replace(/\.[^.]+$/, '.jpg');
    }

    // Parse link if provided
    let parsedLink = {};
    if (link) {
      try {
        parsedLink = typeof link === 'string' ? JSON.parse(link) : link;
      } catch (e) {
        console.error('Error parsing link:', e);
      }
    }

    // Create story
    const story = await Story.create({
      user: userId,
      mediaType,
      mediaUrl,
      mediaCloudinaryId,
      thumbnail: thumbnailUrl || null,
      duration: duration ? parseInt(duration) : 0,
      link: parsedLink,
      caption: caption || '',
      backgroundColor: backgroundColor || '#000000',
    });

    // Populate user details
    await story.populate('user', 'name avatar');

    // Emit socket event to notify followers
    const io = req.app.get('io');
    if (io) {
      io.emit('story:new', {
        userId: userId.toString(),
        story: story,
      });
    }

    res.status(201).json({
      success: true,
      message: 'Story created successfully',
      data: story,
    });
  } catch (error) {
    console.error('Error creating story:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create story',
      error: error.message,
    });
  }
};

// @desc    Get all active stories (grouped by user)
// @route   GET /api/stories
// @access  Private
exports.getAllStories = async (req, res) => {
  try {
    const currentUserId = req.user._id;

    // Get all active stories
    const stories = await Story.find({
      isActive: true,
      expiresAt: { $gt: new Date() },
    })
      .populate('user', 'name avatar')
      .sort({ createdAt: -1 });

    // Group stories by user
    const groupedStories = {};
    
    stories.forEach((story) => {
      const userId = story.user._id.toString();
      
      if (!groupedStories[userId]) {
        groupedStories[userId] = {
          user: story.user,
          stories: [],
          hasUnviewed: false,
          lastStoryTime: story.createdAt,
        };
      }
      
      // Check if current user has viewed this story
      const hasViewed = story.views.some(
        (view) => view.user.toString() === currentUserId.toString()
      );
      
      if (!hasViewed) {
        groupedStories[userId].hasUnviewed = true;
      }
      
      groupedStories[userId].stories.push({
        _id: story._id,
        mediaType: story.mediaType,
        mediaUrl: story.mediaUrl,
        thumbnail: story.thumbnail,
        duration: story.duration,
        link: story.link,
        caption: story.caption,
        backgroundColor: story.backgroundColor,
        viewCount: story.views.length,
        hasViewed: hasViewed,
        createdAt: story.createdAt,
        expiresAt: story.expiresAt,
      });
    });

    // Convert to array and sort (user's own stories first, then by most recent)
    const storiesArray = Object.values(groupedStories).sort((a, b) => {
      // Current user's stories first
      if (a.user._id.toString() === currentUserId.toString()) return -1;
      if (b.user._id.toString() === currentUserId.toString()) return 1;
      
      // Then by most recent story
      return new Date(b.lastStoryTime) - new Date(a.lastStoryTime);
    });

    res.status(200).json({
      success: true,
      count: storiesArray.length,
      data: storiesArray,
    });
  } catch (error) {
    console.error('Error fetching stories:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch stories',
      error: error.message,
    });
  }
};

// @desc    Get user's own stories
// @route   GET /api/stories/my-stories
// @access  Private
exports.getMyStories = async (req, res) => {
  try {
    const userId = req.user._id;

    const stories = await Story.find({
      user: userId,
      isActive: true,
      expiresAt: { $gt: new Date() },
    })
      .populate('user', 'name avatar')
      .populate('views.user', 'name avatar')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: stories.length,
      data: stories,
    });
  } catch (error) {
    console.error('Error fetching my stories:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch your stories',
      error: error.message,
    });
  }
};

// @desc    Get specific user's stories
// @route   GET /api/stories/user/:userId
// @access  Private
exports.getUserStories = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user._id;

    const stories = await Story.find({
      user: userId,
      isActive: true,
      expiresAt: { $gt: new Date() },
    })
      .populate('user', 'name avatar')
      .sort({ createdAt: -1 });

    // Add view information for current user
    const storiesWithViewInfo = stories.map((story) => {
      const hasViewed = story.views.some(
        (view) => view.user.toString() === currentUserId.toString()
      );
      
      return {
        _id: story._id,
        user: story.user,
        mediaType: story.mediaType,
        mediaUrl: story.mediaUrl,
        thumbnail: story.thumbnail,
        duration: story.duration,
        link: story.link,
        caption: story.caption,
        backgroundColor: story.backgroundColor,
        viewCount: story.views.length,
        hasViewed: hasViewed,
        createdAt: story.createdAt,
        expiresAt: story.expiresAt,
      };
    });

    res.status(200).json({
      success: true,
      count: storiesWithViewInfo.length,
      data: storiesWithViewInfo,
    });
  } catch (error) {
    console.error('Error fetching user stories:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user stories',
      error: error.message,
    });
  }
};

// @desc    Add view to a story
// @route   POST /api/stories/:storyId/view
// @access  Private
exports.addStoryView = async (req, res) => {
  try {
    const { storyId } = req.params;
    const userId = req.user._id;

    const story = await Story.findById(storyId);

    if (!story) {
      return res.status(404).json({
        success: false,
        message: 'Story not found',
      });
    }

    // Check if story is expired
    if (story.isExpired()) {
      return res.status(400).json({
        success: false,
        message: 'Story has expired',
      });
    }

    // Add view
    await story.addView(userId);

    // Emit socket event to story owner
    const io = req.app.get('io');
    if (io && story.user.toString() !== userId.toString()) {
      io.emit('story:viewed', {
        storyId: storyId,
        viewerId: userId.toString(),
        storyOwnerId: story.user.toString(),
      });
    }

    res.status(200).json({
      success: true,
      message: 'View added successfully',
      viewCount: story.views.length,
    });
  } catch (error) {
    console.error('Error adding story view:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add view',
      error: error.message,
    });
  }
};

// @desc    Get story viewers
// @route   GET /api/stories/:storyId/viewers
// @access  Private
exports.getStoryViewers = async (req, res) => {
  try {
    const { storyId } = req.params;
    const userId = req.user._id;

    const story = await Story.findById(storyId).populate('views.user', 'name avatar');

    if (!story) {
      return res.status(404).json({
        success: false,
        message: 'Story not found',
      });
    }

    // Only story owner can see viewers
    if (story.user.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only view your own story viewers',
      });
    }

    // Sort viewers by most recent
    const viewers = story.views
      .sort((a, b) => new Date(b.viewedAt) - new Date(a.viewedAt))
      .map((view) => ({
        user: view.user,
        viewedAt: view.viewedAt,
      }));

    res.status(200).json({
      success: true,
      count: viewers.length,
      data: viewers,
    });
  } catch (error) {
    console.error('Error fetching story viewers:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch viewers',
      error: error.message,
    });
  }
};

// @desc    Delete a story
// @route   DELETE /api/stories/:storyId
// @access  Private
exports.deleteStory = async (req, res) => {
  try {
    const { storyId } = req.params;
    const userId = req.user._id;

    const story = await Story.findById(storyId);

    if (!story) {
      return res.status(404).json({
        success: false,
        message: 'Story not found',
      });
    }

    // Only story owner can delete
    if (story.user.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only delete your own stories',
      });
    }

    // Delete from Cloudinary
    try {
      // Delete media (specify resource_type for videos)
      await cloudinary.uploader.destroy(story.mediaCloudinaryId, {
        resource_type: story.mediaType === 'video' ? 'video' : 'image'
      });
      console.log(`✓ Deleted ${story.mediaType} from Cloudinary: ${story.mediaCloudinaryId}`);
    } catch (cloudinaryError) {
      console.error('Error deleting from Cloudinary:', cloudinaryError.message);
      // Continue with database deletion even if Cloudinary fails
    }

    // Delete story from database
    await Story.findByIdAndDelete(storyId);

    // Emit socket event
    const io = req.app.get('io');
    if (io) {
      io.emit('story:deleted', {
        storyId: storyId,
        userId: userId.toString(),
      });
    }

    res.status(200).json({
      success: true,
      message: 'Story deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting story:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete story',
      error: error.message,
    });
  }
};

// @desc    Clean up expired stories (cron job)
// @route   DELETE /api/stories/cleanup
// @access  Private (Admin only - add auth middleware)
exports.cleanupExpiredStories = async (req, res) => {
  try {
    const result = await Story.deleteExpiredStories();

    res.status(200).json({
      success: true,
      message: `Deleted ${result.deletedCount} expired stories`,
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error('Error cleaning up expired stories:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cleanup expired stories',
      error: error.message,
    });
  }
};
