const User = require('../models/User');
const Message = require('../models/Message');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const { processImage } = require('../middleware/upload');

/**
 * @desc    Create new user
 * @route   POST /api/users
 * @access  Public
 */
exports.createUser = async (req, res, next) => {
  try {
    const { name, email, phone, bio } = req.body;

    let avatarUrl = null;
    let avatarCloudinaryId = null;

    // If avatar file is uploaded
    if (req.file) {
      const processedBuffer = await processImage(req.file.buffer, {
        width: 500,
        height: 500,
        quality: 85,
      });

      const result = await uploadToCloudinary(processedBuffer, 'mobile-app/avatars');
      avatarUrl = result.secure_url;
      avatarCloudinaryId = result.public_id;
    }

    const user = await User.create({
      name,
      email,
      phone,
      bio,
      avatar: avatarUrl,
      avatarCloudinaryId,
    });

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all users (excluding current user)
 * @route   GET /api/users
 * @access  Private (requires authentication)
 */
exports.getAllUsers = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    
    // Create query to exclude current user
    const query = { 
      isActive: true,
      _id: { $ne: req.user._id } // Exclude current user
    };

    // Search in name and email
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    // Get users with pagination and sort by last active (or online status)
    const users = await User.find(query)
      .select('-password') // Don't send password hashes
      .sort({ isOnline: -1, lastActive: -1, name: 1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .lean() // Convert to plain JS object for performance
      .exec();

    const count = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      users,
      pagination: {
        total: count,
        page: parseInt(page, 10),
        pages: Math.ceil(count / limit),
        limit: parseInt(limit, 10)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single user
 * @route   GET /api/users/:id
 * @access  Public
 */
exports.getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update user
 * @route   PUT /api/users/:id
 * @access  Public
 */
exports.updateUser = async (req, res, next) => {
  try {
    const { name, phone, bio } = req.body;
    
    // Get user ID from params or from authenticated user
    const userId = req.params.id || req.user._id;

    let user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Update avatar if new file is uploaded
    if (req.file) {
      // Delete old avatar from Cloudinary
      if (user.avatarCloudinaryId) {
        await deleteFromCloudinary(user.avatarCloudinaryId);
      }

      const processedBuffer = await processImage(req.file.buffer, {
        width: 500,
        height: 500,
        quality: 85,
      });

      const result = await uploadToCloudinary(processedBuffer, 'avatars');
      user.avatar = result.secure_url;
      user.avatarCloudinaryId = result.public_id;
    }

    // Update other fields
    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (bio !== undefined) user.bio = bio;

    await user.save();

    // Return user without password
    const userResponse = {
      _id: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      bio: user.bio,
      phone: user.phone,
      createdAt: user.createdAt,
    };

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: userResponse,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete user
 * @route   DELETE /api/users/:id
 * @access  Public
 */
exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Delete avatar from Cloudinary
    if (user.avatarCloudinaryId) {
      await deleteFromCloudinary(user.avatarCloudinaryId);
    }

    // Soft delete (set isActive to false)
    user.isActive = false;
    await user.save();

    // Or hard delete:
    // await user.deleteOne();

    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all users with last message and unread count
 * @route   GET /api/users/with-messages
 * @access  Private
 */
exports.getUsersWithLastMessage = async (req, res, next) => {
  try {
    const currentUserId = req.user._id;
    const { page = 1, limit = 100 } = req.query;

    // Get current user's blocked list
    const currentUser = await User.findById(currentUserId).select('blockedUsers');
    const blockedUserIds = currentUser?.blockedUsers || [];

    // Get all users except current user and blocked users
    const users = await User.find({ 
      _id: { $ne: currentUserId, $nin: blockedUserIds }
    })
      .select('name email avatar bio isOnline lastActive')
      .sort({ name: 1 })
      .limit(parseInt(limit))
      .skip((page - 1) * limit);

    // Get last message and unread count for each user
    const usersWithMessages = await Promise.all(
      users.map(async (user) => {
        // Get last message between current user and this user
        const lastMessage = await Message.findOne({
          $or: [
            { sender: currentUserId, receiver: user._id },
            { sender: user._id, receiver: currentUserId },
          ],
        })
          .sort({ createdAt: -1 })
          .select('content messageType createdAt sender');

        // Get unread count (messages sent by this user to current user that are unread)
        const unreadCount = await Message.countDocuments({
          sender: user._id,
          receiver: currentUserId,
          isRead: false,
        });

        return {
          _id: user._id,
          name: user.name,
          email: user.email,
          avatar: user.avatar,
          bio: user.bio,
          isOnline: user.isOnline,
          lastActive: user.lastActive,
          lastMessage: lastMessage ? {
            content: lastMessage.content,
            messageType: lastMessage.messageType,
            createdAt: lastMessage.createdAt,
            isSentByMe: lastMessage.sender.toString() === currentUserId.toString(),
          } : null,
          unreadCount,
        };
      })
    );

    // Sort by last message time (most recent first)
    usersWithMessages.sort((a, b) => {
      const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return bTime - aTime;
    });

    const total = await User.countDocuments({ _id: { $ne: currentUserId } });

    res.status(200).json({
      success: true,
      data: usersWithMessages,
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
 * @desc    Block a user (hide from list)
 * @route   POST /api/users/:userId/block
 * @access  Private
 */
exports.blockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user._id;

    // Add user to blocked list
    await User.findByIdAndUpdate(currentUserId, {
      $addToSet: { blockedUsers: userId },
    });

    // Delete all call history with this user
    const CallHistory = require('../models/CallHistory');
    await CallHistory.deleteMany({
      $or: [
        { caller: currentUserId, receiver: userId },
        { caller: userId, receiver: currentUserId },
      ],
    });

    res.status(200).json({
      success: true,
      message: 'User blocked successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Unblock a user
 * @route   DELETE /api/users/:userId/block
 * @access  Private
 */
exports.unblockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user._id;

    // Remove user from blocked list
    await User.findByIdAndUpdate(currentUserId, {
      $pull: { blockedUsers: userId },
    });

    res.status(200).json({
      success: true,
      message: 'User unblocked successfully',
    });
  } catch (error) {
    next(error);
  }
};
