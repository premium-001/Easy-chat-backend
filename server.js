require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const connectDB = require('./config/database');
const errorHandler = require('./middleware/errorHandler');

// ANSI color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  bold: '\x1b[1m'
};

// Status icons
const icons = {
  success: '✓',
  error: '✗',
  info: 'ℹ'
};

// Helper function to log status
const logStatus = (message, status = 'success') => {
  const color = status === 'success' ? colors.green : status === 'error' ? colors.red : colors.blue;
  const icon = status === 'success' ? icons.success : status === 'error' ? icons.error : icons.info;
  console.log(`${color}${colors.bold}${icon}${colors.reset} ${color}${message}${colors.reset}`);
};

// Import routes
const imageRoutes = require('./routes/imageRoutes');
const userRoutes = require('./routes/userRoutes');
const authRoutes = require('./routes/authRoutes');
const chatRoutes = require('./routes/chatRoutes');
const storyRoutes = require('./routes/storyRoutes');
const callRoutes = require('./routes/callRoutes');

// Initialize express app
const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// Connect to MongoDB
let isMongoConnected = false;
connectDB()
  .then(() => {
    isMongoConnected = true;
    logStatus('MongoDB Connected Successfully', 'success');
  })
  .catch((err) => {
    isMongoConnected = false;
    logStatus(`MongoDB Connection Failed: ${err.message}`, 'error');
  });

// Middleware
app.use(helmet()); // Security headers
app.use(cors()); // Enable CORS
// Morgan logging disabled for cleaner output - only errors will be shown
// app.use(morgan('dev')); 
app.use(compression()); // Compress responses
app.use(express.json({ limit: '100mb' })); // Parse JSON bodies with 100MB limit
app.use(express.urlencoded({ extended: true, limit: '100mb' })); // Parse URL-encoded bodies with 100MB limit

// Health check route
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Mobile Server API is running',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      images: '/api/images',
      users: '/api/users',
    },
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/stories', storyRoutes);
app.use('/api/calls', callRoutes);

// Socket.io connection handling
const onlineUsers = new Map(); // Store online users: userId -> socketId

io.on('connection', (socket) => {
  // console.log('New client connected:', socket.id);

  // User joins
  socket.on('user:join', async (userId) => {
    onlineUsers.set(userId, socket.id);
    socket.userId = userId;
    // console.log(`User ${userId} joined with socket ${socket.id}`);
    
    // Update user online status in database
    try {
      const User = require('./models/User');
      await User.findByIdAndUpdate(userId, {
        isOnline: true,
        lastSeen: new Date(),
      });
      
      // Broadcast online status to all connected clients
      io.emit('user:status', { userId, isOnline: true });
      // console.log(`User ${userId} is now online`);
    } catch (error) {
      console.error('Error updating user online status:', error);
    }
  });

  // Send message
  socket.on('message:send', (data) => {
    const { receiverId, message } = data;
    const receiverSocketId = onlineUsers.get(receiverId);
    
    if (receiverSocketId) {
      // Send to specific user
      io.to(receiverSocketId).emit('message:receive', message);
    }
    
    // Send back to sender for confirmation
    socket.emit('message:sent', message);
  });

  // Typing indicator
  socket.on('typing:start', (data) => {
    const { receiverId, senderId } = data;
    const receiverSocketId = onlineUsers.get(receiverId);
    
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('typing:show', { userId: senderId });
    }
  });

  socket.on('typing:stop', (data) => {
    const { receiverId, senderId } = data;
    const receiverSocketId = onlineUsers.get(receiverId);
    
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('typing:hide', { userId: senderId });
    }
  });

  // Message read receipt
  socket.on('message:read', (data) => {
    const { senderId, messageId } = data;
    const senderSocketId = onlineUsers.get(senderId);
    
    if (senderSocketId) {
      io.to(senderSocketId).emit('message:read:confirm', { messageId });
    }
  });

  // Message deleted
  socket.on('message:deleted', (data) => {
    const { receiverId, messageId } = data;
    // console.log('=== MESSAGE DELETED EVENT RECEIVED ON SERVER ===');
    // console.log('Message ID:', messageId);
    // console.log('Receiver ID:', receiverId);
    
    const receiverSocketId = onlineUsers.get(receiverId);
    // console.log('Receiver socket ID:', receiverSocketId);
    
    if (receiverSocketId) {
      // console.log('Emitting message:deleted to receiver');
      io.to(receiverSocketId).emit('message:deleted', { messageId });
      // console.log('Event emitted successfully');
    } else {
      console.error(`❌ Error: Receiver ${receiverId} not online for message deletion`);
    }
  });

  // ========== AUDIO CALL EVENTS ==========
  
  // Store active calls for history tracking
  const activeCalls = new Map(); // callerId -> { receiverId, startedAt }
  
  // Initiate call
  socket.on('call:initiate', (data) => {
    const { callerId, receiverId, callerInfo } = data;
    const receiverSocketId = onlineUsers.get(receiverId);
    
    // console.log(`Call initiated from ${callerId} to ${receiverId}`);
    
    // Store call initiation time
    activeCalls.set(callerId, {
      receiverId,
      startedAt: new Date(),
      callStatus: 'calling',
    });
    
    if (receiverSocketId) {
      // Send call notification to receiver
      io.to(receiverSocketId).emit('call:incoming', {
        callerId,
        callerInfo,
      });
      // console.log(`Incoming call sent to ${receiverId}`);
    } else {
      // Receiver is offline - save as missed call
      socket.emit('call:user-offline', { receiverId });
      console.error(`❌ Call Error: Receiver ${receiverId} is offline`);
      
      // Save missed call to database
      const CallHistory = require('./models/CallHistory');
      CallHistory.create({
        caller: callerId,
        receiver: receiverId,
        callType: 'audio',
        callStatus: 'missed',
        duration: 0,
        startedAt: new Date(),
      }).catch(err => console.error('Error saving call history:', err));
      
      activeCalls.delete(callerId);
    }
  });

  // Show outgoing call modal on caller's side
  socket.on('call:outgoing:self', (data) => {
    const { receiverId, receiverInfo } = data;
    // console.log(`Outgoing call modal for caller to ${receiverId}`);
    
    // Send back to the same socket (caller)
    socket.emit('call:outgoing:self', {
      receiverId,
      receiverInfo,
    });
  });

  // Accept call
  socket.on('call:accept', (data) => {
    const { callerId, receiverId } = data;
    const callerSocketId = onlineUsers.get(callerId);
    
    // console.log(`Call accepted by ${receiverId}`);
    
    // Update call status to accepted
    const callData = activeCalls.get(callerId);
    if (callData) {
      callData.callStatus = 'accepted';
      callData.acceptedAt = new Date();
    }
    
    if (callerSocketId) {
      io.to(callerSocketId).emit('call:accepted', { receiverId });
      // console.log(`Call acceptance sent to ${callerId}`);
    }
  });

  // Reject call
  socket.on('call:reject', (data) => {
    const { callerId, receiverId } = data;
    const callerSocketId = onlineUsers.get(callerId);
    
    // console.log(`Call rejected by ${receiverId}`);
    
    // Save rejected call to database
    const callData = activeCalls.get(callerId);
    if (callData) {
      const CallHistory = require('./models/CallHistory');
      CallHistory.create({
        caller: callerId,
        receiver: receiverId,
        callType: 'audio',
        callStatus: 'rejected',
        duration: 0,
        startedAt: callData.startedAt,
        endedAt: new Date(),
      }).catch(err => console.error('Error saving call history:', err));
      
      activeCalls.delete(callerId);
    }
    
    if (callerSocketId) {
      io.to(callerSocketId).emit('call:rejected', { receiverId });
      // console.log(`Call rejection sent to ${callerId}`);
    }
  });

  // End call - PROPER handling for both sides
  socket.on('call:end', (data) => {
    const { userId, otherUserId, duration } = data;
    const otherSocketId = onlineUsers.get(otherUserId);
    
    // console.log(`Call ended by ${userId}`);
    
    // Save completed call to database
    const callData = activeCalls.get(userId) || activeCalls.get(otherUserId);
    if (callData) {
      const CallHistory = require('./models/CallHistory');
      const callerId = activeCalls.has(userId) ? userId : otherUserId;
      const receiverId = activeCalls.has(userId) ? otherUserId : userId;
      
      // Calculate duration if call was accepted
      let callDuration = duration || 0;
      if (callData.acceptedAt && callData.callStatus === 'accepted') {
        callDuration = Math.floor((new Date() - callData.acceptedAt) / 1000);
      }
      
      const callStatus = callData.callStatus === 'accepted' ? 'completed' : 'cancelled';
      
      CallHistory.create({
        caller: callerId,
        receiver: receiverId,
        callType: 'audio',
        callStatus: callStatus,
        duration: callDuration,
        startedAt: callData.startedAt,
        endedAt: new Date(),
      }).catch(err => console.error('Error saving call history:', err));
      
      activeCalls.delete(userId);
      activeCalls.delete(otherUserId);
    }
    
    if (otherSocketId) {
      io.to(otherSocketId).emit('call:ended', { userId: userId });
      // console.log(`Call end notification sent to ${otherUserId}`);
    }
  });

  // WebRTC Signaling - Offer
  socket.on('webrtc:offer', (data) => {
    const { receiverId, offer } = data;
    const receiverSocketId = onlineUsers.get(receiverId);
    
    // console.log(`WebRTC offer from ${socket.userId} to ${receiverId}`);
    
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('webrtc:offer', {
        senderId: socket.userId,
        offer,
      });
    }
  });

  // WebRTC Signaling - Answer
  socket.on('webrtc:answer', (data) => {
    const { callerId, answer } = data;
    const callerSocketId = onlineUsers.get(callerId);
    
    // console.log(`WebRTC answer from ${socket.userId} to ${callerId}`);
    
    if (callerSocketId) {
      io.to(callerSocketId).emit('webrtc:answer', {
        senderId: socket.userId,
        answer,
      });
    }
  });

  // WebRTC Signaling - ICE candidate exchange
  socket.on('webrtc:ice-candidate', ({ receiverId, candidate }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    // console.log(`ICE candidate from ${socket.userId} to ${receiverId}`);
    
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('webrtc:ice-candidate', {
        senderId: socket.userId,
        candidate,
      });
    }
  });

  // REAL Audio data transmission (base64)
  socket.on('audio:data', ({ receiverId, audioData }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    // console.log(`🎤 Audio data from ${socket.userId} to ${receiverId} (${audioData ? audioData.length : 0} bytes)`);
    
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('audio:data', {
        senderId: socket.userId,
        audioData,
      });
      // console.log(`🔊 Audio forwarded to ${receiverId}`);
    } else {
      console.error(`❌ Audio Error: Receiver ${receiverId} not online`);
    }
  });

  // User disconnects
  socket.on('disconnect', async () => {
    if (socket.userId) {
      onlineUsers.delete(socket.userId);
      // console.log(`User ${socket.userId} disconnected`);
      
      // Update user offline status in database
      try {
        const User = require('./models/User');
        await User.findByIdAndUpdate(socket.userId, {
          isOnline: false,
          lastSeen: new Date(),
        });
        
        // Broadcast offline status to all connected clients
        io.emit('user:status', { userId: socket.userId, isOnline: false });
        // console.log(`User ${socket.userId} is now offline`);
      } catch (error) {
        console.error('❌ Error updating user offline status:', error);
      }
    }
  });
});

// Make io accessible to routes
app.set('io', io);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// Error handler middleware (must be last)
app.use(errorHandler);

// Automatic cleanup of expired stories (runs every hour)
const Story = require('./models/Story');

const cleanupExpiredStories = async () => {
  try {
    const result = await Story.deleteExpiredStories();
    if (result.deletedCount > 0) {
      logStatus(`Auto-cleanup: Deleted ${result.deletedCount} expired stories (${result.cloudinaryDeleteCount} from Cloudinary)`, 'info');
    }
  } catch (error) {
    console.error('Error in automatic story cleanup:', error.message);
  }
};

// Run cleanup every hour (3600000 ms)
setInterval(cleanupExpiredStories, 3600000);

// Run cleanup on server start (after 10 seconds)
setTimeout(cleanupExpiredStories, 10000);

// Start server
const PORT = process.env.PORT || 5000;
let isServerRunning = false;
let isSocketReady = false;

server.listen(PORT, () => {
  isServerRunning = true;
  isSocketReady = true;
  
  console.log('\n' + '='.repeat(50));
  console.log(`${colors.bold}${colors.blue}   EasyChat Server Status${colors.reset}`);
  console.log('='.repeat(50) + '\n');
  
  logStatus(`Server running on port ${PORT}`, 'success');
  logStatus(`Environment: ${process.env.NODE_ENV || 'development'}`, 'success');
  logStatus('Socket.io ready for real-time chat', 'success');
  logStatus('Auto-cleanup: Running every hour for expired stories', 'info');
  
  // Check MongoDB status after a short delay
  setTimeout(() => {
    if (isMongoConnected) {
      logStatus('All systems operational', 'success');
    } else {
      logStatus('Warning: MongoDB not connected', 'error');
    }
    console.log('\n' + '='.repeat(50) + '\n');
  }, 3000);
});

server.on('error', (err) => {
  isServerRunning = false;
  logStatus(`Server failed to start: ${err.message}`, 'error');
  process.exit(1);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  logStatus(`Unhandled Rejection: ${err.message}`, 'error');
  logStatus('Shutting down server...', 'error');
  server.close(() => {
    process.exit(1);
  });
});

// Handle process termination
process.on('SIGTERM', () => {
  logStatus('SIGTERM received, shutting down gracefully...', 'error');
  server.close(() => {
    logStatus('Server closed', 'error');
    process.exit(0);
  });
});
