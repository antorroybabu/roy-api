const express = require('express');
const path = require('path');
require('dotenv').config();

const authRoutes = require('./routes/auth.js');
const postRoutes = require('./routes/posts.js');
const mediaRoutes = require('./routes/media.js');
const categoryRoutes = require('./routes/categories.js');
const commentRoutes = require('./routes/comments.js');
const notificationRoutes = require('./routes/notifications.js');
const permissionRoutes = require('./routes/permissions.js');
const userRoutes = require('./routes/users.js');
const { seedAdminUser } = require('./utils/db.js');

seedAdminUser();

const app = express();
const PORT = process.env.PORT || 3001;

const allowedOrigins = [
  'https://admin.akumasura.com',
  'http://admin.akumasura.com',
  'https://akumasura.com',
  'http://akumasura.com',
  'http://localhost:5173',
  'http://localhost:8081'
];

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
  } else {
    res.header('Access-Control-Allow-Origin', 'https://admin.akumasura.com');
  }
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Credentials', 'true');
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json());

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/users', userRoutes);

app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`API server running on port ${PORT}`);
});
