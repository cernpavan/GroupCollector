const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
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
});

pool.on('connect', () => {
  console.log('Database connected');
});

pool.on('error', (err) => {
  console.error('Unexpected database error:', err);
  process.exit(-1);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};






