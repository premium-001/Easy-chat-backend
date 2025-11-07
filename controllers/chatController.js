const Message = require('../models/Message');
const User = require('../models/User');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const { processImage } = require('../middleware/upload');

/**
 * @desc    Send a message
 * @route   POST /api/chat/send
 * @access  Private
 */
exports.sendMessage = async (req, res, next) => {
  try {
    const { 
      receiverId, 
      content, 
      messageType = 'text', 
      replyTo, 
      isForwarded, 
      originalSender, 
      imageUrl: forwardedImageUrl,
      videoUrl: forwardedVideoUrl,
      videoThumbnail: forwardedVideoThumbnail,
      videoDuration: forwardedVideoDuration,
      audioUrl: forwardedAudioUrl,
      audioDuration: forwardedAudioDuration
    } = req.body;
    const senderId = req.user._id;

    // Validate receiver exists
    const receiver = await User.findById(receiverId);
    if (!receiver) {
      return res.status(404).json({
        success: false,
        message: 'Receiver not found',
      });
    }

    let imageUrl = null;
    let imageCloudinaryId = null;
    let videoUrl = null;
    let videoCloudinaryId = null;
    let videoThumbnail = null;
    let videoDuration = null;
    let audioUrl = null;
    let audioCloudinaryId = null;
    let audioDuration = null;

    // Get uploaded file (from upload.any())
    const uploadedFile = req.files && req.files.length > 0 ? req.files[0] : null;

    // Handle image upload if present (new image)
    if (uploadedFile && messageType === 'image') {
      const processedBuffer = await processImage(uploadedFile.buffer, {
        width: 1200,
        height: 1200,
        quality: 85,
      });

      const result = await uploadToCloudinary(processedBuffer, 'chat-images');
      imageUrl = result.secure_url;
      imageCloudinaryId = result.public_id;
    } 
    // Handle video upload if present (new video)
    else if (uploadedFile && messageType === 'video') {
      // Upload video to Cloudinary with compression for faster delivery
      const result = await uploadToCloudinary(uploadedFile.buffer, 'chat-videos', {
        resource_type: 'video',
        folder: 'chat-videos',
        chunk_size: 6000000, // 6MB chunks for large files
        transformation: [
          { quality: 'auto:low' }, // Automatic quality optimization (low quality for smaller size)
          { fetch_format: 'mp4' }, // Convert to MP4 for better compatibility
        ],
      });
      
      videoUrl = result.secure_url;
      videoCloudinaryId = result.public_id;
      videoDuration = result.duration; // Duration in seconds
      
      // Generate thumbnail from video
      videoThumbnail = result.secure_url.replace(/\.[^.]+$/, '.jpg');
    }
    // Handle audio upload if present (new audio)
    else if (uploadedFile && messageType === 'audio') {
      // Upload audio directly to Cloudinary
      const result = await uploadToCloudinary(uploadedFile.buffer, 'chat-audios', {
        resource_type: 'video', // Cloudinary uses 'video' for audio files
        folder: 'chat-audios',
        format: 'm4a', // Convert to m4a for better compatibility
      });
      
      audioUrl = result.secure_url;
      audioCloudinaryId = result.public_id;
      audioDuration = result.duration; // Duration in seconds
    }
    // Handle forwarded image (use existing image URL)
    else if (isForwarded && messageType === 'image' && forwardedImageUrl) {
      imageUrl = forwardedImageUrl;
      // For forwarded images, we don't have cloudinaryId, which is fine
    }
    // Handle forwarded video (use existing video URL)
    else if (isForwarded && messageType === 'video' && forwardedVideoUrl) {
      videoUrl = forwardedVideoUrl;
      videoThumbnail = forwardedVideoThumbnail;
      videoDuration = forwardedVideoDuration ? parseFloat(forwardedVideoDuration) : null;
      // For forwarded videos, we don't have cloudinaryId, which is fine
    }
    // Handle forwarded audio (use existing audio URL)
    else if (isForwarded && messageType === 'audio' && forwardedAudioUrl) {
      audioUrl = forwardedAudioUrl;
      audioDuration = forwardedAudioDuration ? parseFloat(forwardedAudioDuration) : null;
      // For forwarded audio, we don't have cloudinaryId, which is fine
    }

    // Create message
    const message = await Message.create({
      sender: senderId,
      receiver: receiverId,
      content: content || '',
      messageType,
      image: imageUrl,
      imageCloudinaryId,
      video: videoUrl,
      videoCloudinaryId,
      videoThumbnail,
      videoDuration,
      audio: audioUrl,
      audioCloudinaryId,
      audioDuration,
      replyTo: replyTo || null,
      isForwarded: isForwarded || false,
      originalSender: originalSender || null,
    });

    // Populate sender info
    await message.populate('sender', 'name avatar');
    await message.populate('receiver', 'name avatar');
    if (replyTo) {
      await message.populate({
        path: 'replyTo',
        populate: { path: 'sender', select: 'name avatar' }
      });
    }
    if (originalSender) {
      await message.populate('originalSender', 'name avatar');
    }

    res.status(201).json({
      success: true,
      data: message,
    });
  } catch (error) {
    console.error('Error in sendMessage:', error);
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      messageType: req.body.messageType,
    });
    
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to send message',
    });
  }
};

/**
 * @desc    Get messages between two users
 * @route   GET /api/chat/:userId
 * @access  Private
 */
exports.getMessages = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user._id;
    const { page = 1, limit = 50 } = req.query;

    const skip = (page - 1) * limit;

    // Get messages between current user and specified user
    // Exclude messages deleted for current user
    const messages = await Message.find({
      $or: [
        { sender: currentUserId, receiver: userId },
        { sender: userId, receiver: currentUserId },
      ],
      deletedFor: { $ne: currentUserId },
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('sender', 'name avatar')
      .populate('receiver', 'name avatar')
      .populate({
        path: 'replyTo',
        populate: { path: 'sender', select: 'name avatar' }
      })
      .populate('originalSender', 'name avatar');

    // Reverse to show oldest first
    messages.reverse();

    // Mark messages as read
    await Message.updateMany(
      {
        sender: userId,
        receiver: currentUserId,
        isRead: false,
      },
      {
        isRead: true,
        readAt: new Date(),
      }
    );

    const total = await Message.countDocuments({
      $or: [
        { sender: currentUserId, receiver: userId },
        { sender: userId, receiver: currentUserId },
      ],
    });

    res.status(200).json({
      success: true,
      data: messages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all conversations (users with whom current user has chatted)
 * @route   GET /api/chat/conversations
 * @access  Private
 */
exports.getConversations = async (req, res, next) => {
  try {
    const currentUserId = req.user._id;

    // Get all unique users with whom current user has chatted
    const conversations = await Message.aggregate([
      {
        $match: {
          $or: [{ sender: currentUserId }, { receiver: currentUserId }],
        },
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $group: {
          _id: {
            $cond: [
              { $eq: ['$sender', currentUserId] },
              '$receiver',
              '$sender',
            ],
          },
          lastMessage: { $first: '$$ROOT' },
          unreadCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$receiver', currentUserId] },
                    { $eq: ['$isRead', false] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $unwind: '$user',
      },
      {
        $project: {
          user: {
            _id: 1,
            name: 1,
            email: 1,
            avatar: 1,
            isOnline: 1,
          },
          lastMessage: 1,
          unreadCount: 1,
        },
      },
      {
        $sort: { 'lastMessage.createdAt': -1 },
      },
    ]);

    res.status(200).json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a message for me
 * @route   DELETE /api/chat/:messageId/delete-for-me
 * @access  Private
 */
exports.deleteMessageForMe = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const currentUserId = req.user._id;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    // Check if user is part of this conversation
    if (
      message.sender.toString() !== currentUserId.toString() &&
      message.receiver.toString() !== currentUserId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this message',
      });
    }

    // Add user to deletedFor array if not already there
    if (!message.deletedFor.includes(currentUserId)) {
      message.deletedFor.push(currentUserId);
      await message.save();
    }

    res.status(200).json({
      success: true,
      message: 'Message deleted for you',
      data: message,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a message for everyone
 * @route   DELETE /api/chat/:messageId/delete-for-everyone
 * @access  Private
 */
exports.deleteMessageForEveryone = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const currentUserId = req.user._id;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    // Only sender can delete for everyone
    if (message.sender.toString() !== currentUserId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Only sender can delete message for everyone',
      });
    }

    // Mark as deleted for everyone
    message.deletedForEveryone = true;
    message.deletedAt = new Date();
    await message.save();

    res.status(200).json({
      success: true,
      message: 'Message deleted for everyone',
      data: message,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a message (legacy - kept for backward compatibility)
 * @route   DELETE /api/chat/:messageId
 * @access  Private
 */
exports.deleteMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const currentUserId = req.user._id;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    // Only sender can delete
    if (message.sender.toString() !== currentUserId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this message',
      });
    }

    // Delete image from Cloudinary if exists
    if (message.imageCloudinaryId) {
      await deleteFromCloudinary(message.imageCloudinaryId);
    }

    await message.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Message deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
