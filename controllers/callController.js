const CallHistory = require('../models/CallHistory');
const User = require('../models/User');

/**
 * @desc    Get call history for current user
 * @route   GET /api/calls/history
 * @access  Private
 */
exports.getCallHistory = async (req, res, next) => {
  try {
    const currentUserId = req.user._id;
    const { page = 1, limit = 50 } = req.query;

    const skip = (page - 1) * limit;

    // Get current user's blocked list
    const currentUser = await User.findById(currentUserId).select('blockedUsers');
    const blockedUserIds = currentUser?.blockedUsers || [];

    // Get all calls where user is either caller or receiver
    const calls = await CallHistory.find({
      $or: [{ caller: currentUserId }, { receiver: currentUserId }],
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('caller', 'name avatar email')
      .populate('receiver', 'name avatar email');

    // Transform data to include call direction and filter out blocked users
    const transformedCalls = calls
      .map((call) => {
        const isOutgoing = call.caller._id.toString() === currentUserId.toString();
        const otherUser = isOutgoing ? call.receiver : call.caller;

        return {
          _id: call._id,
          otherUser: {
            _id: otherUser._id,
            name: otherUser.name,
            avatar: otherUser.avatar,
            email: otherUser.email,
          },
          callType: call.callType,
          callStatus: call.callStatus,
          duration: call.duration,
          direction: isOutgoing ? 'outgoing' : 'incoming',
          startedAt: call.startedAt,
          endedAt: call.endedAt,
          createdAt: call.createdAt,
        };
      })
      .filter((call) => {
        // Filter out calls with blocked users
        return !blockedUserIds.some(
          (blockedId) => blockedId.toString() === call.otherUser._id.toString()
        );
      });

    const total = await CallHistory.countDocuments({
      $or: [{ caller: currentUserId }, { receiver: currentUserId }],
    });

    res.status(200).json({
      success: true,
      data: transformedCalls,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: transformedCalls.length,
        pages: Math.ceil(transformedCalls.length / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create call history entry
 * @route   POST /api/calls/history
 * @access  Private
 */
exports.createCallHistory = async (req, res, next) => {
  try {
    const { receiverId, callType, callStatus, duration, startedAt, endedAt } = req.body;
    const callerId = req.user._id;

    // Validate receiver exists
    const receiver = await User.findById(receiverId);
    if (!receiver) {
      return res.status(404).json({
        success: false,
        message: 'Receiver not found',
      });
    }

    // Create call history
    const callHistory = await CallHistory.create({
      caller: callerId,
      receiver: receiverId,
      callType: callType || 'audio',
      callStatus,
      duration: duration || 0,
      startedAt: startedAt || new Date(),
      endedAt: endedAt || null,
    });

    // Populate user info
    await callHistory.populate('caller', 'name avatar email');
    await callHistory.populate('receiver', 'name avatar email');

    res.status(201).json({
      success: true,
      data: callHistory,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete call history entry
 * @route   DELETE /api/calls/history/:callId
 * @access  Private
 */
exports.deleteCallHistory = async (req, res, next) => {
  try {
    const { callId } = req.params;
    const currentUserId = req.user._id;

    const call = await CallHistory.findById(callId);

    if (!call) {
      return res.status(404).json({
        success: false,
        message: 'Call history not found',
      });
    }

    // Check if user is part of this call
    if (
      call.caller.toString() !== currentUserId.toString() &&
      call.receiver.toString() !== currentUserId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this call history',
      });
    }

    await call.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Call history deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Clear all call history for current user
 * @route   DELETE /api/calls/history
 * @access  Private
 */
exports.clearCallHistory = async (req, res, next) => {
  try {
    const currentUserId = req.user._id;

    await CallHistory.deleteMany({
      $or: [{ caller: currentUserId }, { receiver: currentUserId }],
    });

    res.status(200).json({
      success: true,
      message: 'Call history cleared successfully',
    });
  } catch (error) {
    next(error);
  }
};
