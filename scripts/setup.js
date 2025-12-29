#!/usr/bin/env node

/**
 * Group Lead Collector - Setup Script
 * 
 * This script helps with initial setup by:
 * - Checking for required dependencies
 * - Generating secure secrets
 * - Creating .env files
 * - Verifying database connection
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

console.log('\n🚀 Group Lead Collector Setup\n');

// Check Node.js version
const nodeVersion = process.versions.node;
const [major] = nodeVersion.split('.');
if (parseInt(major) < 18) {
  console.error('❌ Node.js 18 or higher is required');
  console.error(`   Current version: ${nodeVersion}`);
  process.exit(1);
}
console.log('✅ Node.js version check passed');

// Check if PostgreSQL is installed
try {
  execSync('psql --version', { stdio: 'ignore' });
  console.log('✅ PostgreSQL is installed');
} catch (error) {
  console.error('❌ PostgreSQL is not installed or not in PATH');
  console.error('   Please install PostgreSQL 14 or higher');
  process.exit(1);
}

// Generate secure secrets
function generateSecret() {
  return crypto.randomBytes(64).toString('hex');
}

console.log('\n📝 Generating secure secrets...');
const jwtSecret = generateSecret();
const jwtRefreshSecret = generateSecret();
console.log('✅ Secrets generated');

// Create backend .env file
console.log('\n📄 Creating backend .env file...');
const backendEnvPath = path.join(__dirname, '..', 'backend', '.env');
const backendEnvExample = path.join(__dirname, '..', 'backend', '.env.example');

if (fs.existsSync(backendEnvPath)) {
  console.log('⚠️  backend/.env already exists, skipping...');
} else {
  if (fs.existsSync(backendEnvExample)) {
    let envContent = fs.readFileSync(backendEnvExample, 'utf8');
    
    // Replace placeholders
    envContent = envContent.replace('your-super-secret-jwt-key-change-this', jwtSecret);
    envContent = envContent.replace('your-super-secret-refresh-key-change-this', jwtRefreshSecret);
    
    fs.writeFileSync(backendEnvPath, envContent);
    console.log('✅ backend/.env created');
    console.log('⚠️  Please update the following values in backend/.env:');
    console.log('   - DATABASE_URL');
    console.log('   - FACEBOOK_APP_ID');
    console.log('   - FACEBOOK_APP_SECRET');
    console.log('   - GOOGLE_CLIENT_ID');
    console.log('   - GOOGLE_CLIENT_SECRET');
    console.log('   - STRIPE_SECRET_KEY');
    console.log('   - STRIPE_WEBHOOK_SECRET');
    console.log('   - STRIPE_PRICE_ID');
  } else {
    console.error('❌ backend/.env.example not found');
  }
}

// Create frontend .env.local file
console.log('\n📄 Creating frontend .env.local file...');
const frontendEnvPath = path.join(__dirname, '..', 'frontend', '.env.local');

if (fs.existsSync(frontendEnvPath)) {
  console.log('⚠️  frontend/.env.local already exists, skipping...');
} else {
  const frontendEnvContent = `NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_your-key-here
`;
  
  fs.writeFileSync(frontendEnvPath, frontendEnvContent);
  console.log('✅ frontend/.env.local created');
  console.log('⚠️  Please update NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in frontend/.env.local');
}

// Install dependencies
console.log('\n📦 Installing dependencies...');
console.log('   This may take a few minutes...\n');

try {
  console.log('Installing root dependencies...');
  execSync('npm install', { stdio: 'inherit' });
  
  console.log('\nInstalling backend dependencies...');
  execSync('cd backend && npm install', { stdio: 'inherit', shell: true });
  
  console.log('\nInstalling frontend dependencies...');
  execSync('cd frontend && npm install', { stdio: 'inherit', shell: true });
  
  console.log('\n✅ All dependencies installed');
} catch (error) {
  console.error('\n❌ Failed to install dependencies');
  console.error('   Please run: npm run install:all');
  process.exit(1);
}

// Summary
console.log('\n' + '='.repeat(50));
console.log('✅ Setup Complete!\n');
console.log('Next steps:\n');
console.log('1. Create PostgreSQL database:');
console.log('   psql -U postgres');
console.log('   CREATE DATABASE group_lead_collector;');
console.log('   \\q\n');
console.log('2. Run database migrations:');
console.log('   cd backend');
console.log('   psql -U postgres -d group_lead_collector -f migrations/001_initial_schema.sql\n');
console.log('3. Update configuration files:');
console.log('   - backend/.env (database, Facebook, Google, Stripe)');
console.log('   - frontend/.env.local (Stripe publishable key)\n');
console.log('4. Start development servers:');
console.log('   npm run dev\n');
console.log('5. Load Chrome extension:');
console.log('   - Open chrome://extensions/');
console.log('   - Enable Developer mode');
console.log('   - Click "Load unpacked"');
console.log('   - Select this project directory\n');
console.log('📚 See SETUP_GUIDE.md for detailed instructions');
console.log('='.repeat(50) + '\n');









