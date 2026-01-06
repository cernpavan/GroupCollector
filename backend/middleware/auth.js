const jwt = require('jsonwebtoken');

// Authenticate JWT token
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  // Log auth attempts for debugging (in development)
  if (process.env.NODE_ENV === 'development') {
    console.log('Auth middleware:', {
      path: req.path,
      method: req.method,
      hasAuthHeader: !!authHeader,
      origin: req.get('origin')
    });
  }

  if (!token) {
    console.log('Auth rejected: No token provided for', req.method, req.path);
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    console.error('Token verification failed:', {
      path: req.path,
      errorName: error.name,
      errorMessage: error.message
    });

    // Provide more specific error messages
    if (error.name === 'TokenExpiredError') {
      return res.status(403).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(403).json({ error: 'Invalid token', code: 'INVALID_TOKEN' });
    }
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

module.exports = {
  authenticateToken
};






