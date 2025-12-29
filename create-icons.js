// Script to create extension icons
// Run: node create-icons.js

const fs = require('fs');
const path = require('path');

// Create icons directory if it doesn't exist
const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

// Simple base64 encoded 1x1 pixel PNG (will be scaled by Chrome)
// This is a minimal valid PNG file
const minimalPNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

// Create all required icon sizes
const sizes = [16, 32, 48, 128];

sizes.forEach(size => {
  const filename = path.join(iconsDir, `icon${size}.png`);
  
  // For now, create a minimal placeholder
  // Chrome will scale it, but you should replace with proper icons later
  fs.writeFileSync(filename, minimalPNG);
  console.log(`✅ Created ${filename}`);
});

console.log('\n📝 Note: These are placeholder icons.');
console.log('   Replace them with proper icons for production.');
console.log('   You can use create-icons.html to generate better icons.');




