# Mobile Server - Backend API

Backend server for mobile app with image upload functionality using Node.js, Express, MongoDB, Cloudinary, Sharp, and Multer.

## Features

- 🚀 RESTful API with Express.js
- 📦 MongoDB database with Mongoose
- 🖼️ Image upload and processing with Multer and Sharp
- ☁️ Cloud storage with Cloudinary
- 🔒 Security with Helmet
- 📝 Request logging with Morgan
- ⚡ Response compression
- 🎯 Error handling middleware

## Tech Stack

- **Node.js** - Runtime environment
- **Express.js** - Web framework
- **MongoDB** - Database
- **Mongoose** - ODM for MongoDB
- **Multer** - File upload handling
- **Sharp** - Image processing
- **Cloudinary** - Cloud image storage
- **Helmet** - Security headers
- **Morgan** - HTTP request logger
- **CORS** - Cross-origin resource sharing

## Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   - Copy `.env.example` to `.env`
   - Fill in your configuration values:
     ```
     PORT=5000
     NODE_ENV=development
     MONGODB_URI=your_mongodb_connection_string
     CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
     CLOUDINARY_API_KEY=your_cloudinary_api_key
     CLOUDINARY_API_SECRET=your_cloudinary_api_secret
     ```

3. **Start the server:**
   ```bash
   # Development mode with nodemon
   npm run dev

   # Production mode
   npm start
   ```

## API Endpoints

### Images

- **POST** `/api/images/upload` - Upload new image
  - Body: `multipart/form-data`
  - Fields: `image` (file), `title`, `description`, `tags`, `uploadedBy`

- **GET** `/api/images` - Get all images
  - Query params: `page`, `limit`, `tags`, `search`

- **GET** `/api/images/:id` - Get single image

- **PUT** `/api/images/:id` - Update image details
  - Body: `title`, `description`, `tags`

- **DELETE** `/api/images/:id` - Delete image

### Users

- **POST** `/api/users` - Create new user
  - Body: `multipart/form-data`
  - Fields: `avatar` (file), `name`, `email`, `phone`, `bio`

- **GET** `/api/users` - Get all users
  - Query params: `page`, `limit`, `search`

- **GET** `/api/users/:id` - Get single user

- **PUT** `/api/users/:id` - Update user
  - Body: `multipart/form-data`
  - Fields: `avatar` (file), `name`, `phone`, `bio`

- **DELETE** `/api/users/:id` - Delete user (soft delete)

## Project Structure

```
mobile-server/
├── config/
│   ├── database.js          # MongoDB connection
│   └── cloudinary.js        # Cloudinary configuration
├── controllers/
│   ├── imageController.js   # Image CRUD operations
│   └── userController.js    # User CRUD operations
├── middleware/
│   ├── upload.js            # Multer & Sharp configuration
│   └── errorHandler.js      # Error handling middleware
├── models/
│   ├── Image.js             # Image schema
│   └── User.js              # User schema
├── routes/
│   ├── imageRoutes.js       # Image routes
│   └── userRoutes.js        # User routes
├── .env.example             # Environment variables template
├── .gitignore               # Git ignore file
├── package.json             # Dependencies
├── server.js                # Main server file
└── README.md                # Documentation
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `PORT` | Server port | No (default: 5000) |
| `NODE_ENV` | Environment mode | No (default: development) |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | Yes |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Yes |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Yes |
| `MAX_FILE_SIZE` | Maximum file size in bytes | No (default: 5242880) |

## Getting Cloudinary Credentials

1. Sign up at [Cloudinary](https://cloudinary.com/)
2. Go to Dashboard
3. Copy your Cloud Name, API Key, and API Secret
4. Paste them in your `.env` file

## MongoDB Setup

### Local MongoDB:
```
MONGODB_URI=mongodb://localhost:27017/mobile-app
```

### MongoDB Atlas (Cloud):
1. Create account at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Create a cluster
3. Get connection string
4. Replace `<password>` with your database password
```
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/mobile-app?retryWrites=true&w=majority
```

## Testing the API

You can test the API using:
- **Postman** - Import the endpoints
- **Thunder Client** (VS Code extension)
- **cURL** commands

Example upload request:
```bash
curl -X POST http://localhost:5000/api/images/upload \
  -F "image=@/path/to/image.jpg" \
  -F "title=My Image" \
  -F "description=Beautiful sunset" \
  -F "tags=nature,sunset"
```

## Features Explained

### Image Processing
- Automatic image resizing (max 1200x1200)
- Thumbnail generation (300x300)
- Format optimization
- Quality compression

### Cloud Storage
- Images stored on Cloudinary
- Automatic format conversion
- CDN delivery
- Thumbnail generation

### Error Handling
- Comprehensive error messages
- File size validation
- File type validation
- MongoDB validation errors

## Scripts

- `npm start` - Start production server
- `npm run dev` - Start development server with nodemon

## License

ISC

## Support

For issues and questions, please create an issue in the repository.
