const { Pool } = require('pg');

// Connection pool configuration for optimal reuse
const poolConfig = {
  connectionString: process.env.DATABASE_URL,
  // Pool sizing - prevents excessive connections
  max: 20,                    // Maximum connections in pool
  min: 2,                     // Minimum connections to maintain
  idleTimeoutMillis: 30000,   // Close idle connections after 30s
  connectionTimeoutMillis: 10000, // Timeout for acquiring connection
  // Neon DB and Supabase require SSL, local PostgreSQL usually doesn't
  ssl: process.env.DATABASE_URL && (
    process.env.DATABASE_URL.includes('supabase.co') ||
    process.env.DATABASE_URL.includes('neon.tech') ||
    process.env.DATABASE_URL.includes('sslmode=require')
  ) ? {
    rejectUnauthorized: false
  } : process.env.NODE_ENV === 'production' ? {
    rejectUnauthorized: false
  } : false
};

const pool = new Pool(poolConfig);

// Track if initial connection logged to avoid spam
let initialConnectionLogged = false;

pool.on('connect', () => {
  if (!initialConnectionLogged) {
    console.log('Database pool: initial connection established');
    initialConnectionLogged = true;
  }
});

pool.on('error', (err) => {
  console.error('Unexpected database pool error:', err);
  // Don't exit on transient errors - let the pool recover
  if (err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ECONNRESET') {
    console.log('Database connection lost, pool will reconnect automatically');
  } else {
    process.exit(-1);
  }
});

// Test connection on startup
pool.query('SELECT NOW()')
  .then(() => {
    console.log('Database connection verified');
  })
  .catch((err) => {
    console.error('Database connection failed:', err.message);
  });

// Get pool statistics for monitoring
function getPoolStats() {
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount
  };
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
  getPoolStats
};






