const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

// Initialize database connection early
const db = require('./config/database');

const app = express();

// CORS Configuration - Must be before other middleware
app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps, Postman, or curl)
    if (!origin) return callback(null, true);
    
    // List of allowed origins
    const allowedOrigins = [
      process.env.FRONTEND_URL || 'http://localhost:3000',
      'http://localhost:3000',
      'http://127.0.0.1:3000'
    ];
    
    // Allow chrome-extension:// origins
    if (origin.startsWith('chrome-extension://')) {
      return callback(null, true);
    }
    
    // Check if origin is in allowed list
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      // In development, be more permissive
      if (process.env.NODE_ENV === 'development') {
        console.log('CORS: Allowing origin in dev mode:', origin);
        return callback(null, true);
      }
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['Content-Type', 'Authorization']
}));

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(compression());
app.use(morgan('combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate Limiting - more lenient in development
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'development' ? 1000 : 100, // 1000 in dev, 100 in prod
  message: { error: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/leads', require('./routes/leads'));
app.use('/api/groups', require('./routes/groups'));
app.use('/api/integrations', require('./routes/integrations'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/facebook', require('./routes/facebook'));

// Health check - enhanced for extension connectivity testing
app.get('/health', (req, res) => {
  const origin = req.get('origin') || 'no-origin';
  console.log(`Health check from: ${origin}, User-Agent: ${req.get('user-agent')?.substring(0, 50)}`);

  // Include pool stats in development for debugging
  const poolStats = process.env.NODE_ENV === 'development' ? db.getPoolStats() : undefined;

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
    origin: origin,
    ...(poolStats && { database: poolStats })
  });
});

// Debug endpoint for extension connectivity (development only)
if (process.env.NODE_ENV === 'development') {
  app.all('/api/debug/echo', (req, res) => {
    console.log('Debug echo request:', {
      method: req.method,
      headers: {
        origin: req.get('origin'),
        contentType: req.get('content-type'),
        authorization: req.get('authorization') ? 'Bearer [REDACTED]' : 'none'
      },
      body: req.body
    });
    res.json({
      received: true,
      method: req.method,
      headers: req.headers,
      body: req.body,
      timestamp: new Date().toISOString()
    });
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: {
      message: err.message || 'Internal Server Error',
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV}`);
});

module.exports = app;
