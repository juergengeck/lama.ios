#!/usr/bin/env node

// Test script to decode and verify lama invitation URLs
// Usage: node test-invitation-debug.js "https://edda.dev.refinio.one/#base64data"

const url = process.argv[2];

if (!url) {
  console.log('Usage: node test-invitation-debug.js "invitation-url"');
  process.exit(1);
}

console.log('🔍 INVITATION DEBUG ANALYSIS');
console.log('================================');
console.log('Input URL:', url);
console.log('URL length:', url.length);

// Extract hash
const hashIndex = url.indexOf('#');
if (hashIndex === -1) {
  console.error('❌ No hash fragment found in URL');
  process.exit(1);
}

const hashData = url.substring(hashIndex + 1);
console.log('Hash data:', hashData);
console.log('Hash length:', hashData.length);

// Decode base64
try {
  const decoded = Buffer.from(hashData, 'base64').toString('utf8');
  console.log('✅ Base64 decoded successfully');
  console.log('Decoded data:', decoded);
  
  // Parse JSON
  try {
    const invitation = JSON.parse(decoded);
    console.log('✅ JSON parsed successfully');
    console.log('Invitation structure:');
    console.log('  - token:', invitation.token ? `"${invitation.token}" (${invitation.token.length} chars)` : 'MISSING');
    console.log('  - publicKey:', invitation.publicKey ? `"${invitation.publicKey.substring(0, 20)}..." (${invitation.publicKey.length} chars)` : 'MISSING');
    console.log('  - url:', invitation.url || 'MISSING');
    
    // Validate structure
    const isValid = invitation.token && invitation.publicKey && invitation.url;
    console.log('Invitation validity:', isValid ? '✅ VALID' : '❌ INVALID');
    
    if (isValid) {
      console.log('🔗 Connection details:');
      console.log('  - CommServer URL:', invitation.url);
      console.log('  - Token for pairing:', invitation.token);
      console.log('  - Public key available:', !!invitation.publicKey);
    }
    
  } catch (parseError) {
    console.error('❌ JSON parsing failed:', parseError.message);
    console.error('Raw decoded data:', JSON.stringify(decoded));
  }
  
} catch (decodeError) {
  console.error('❌ Base64 decoding failed:', decodeError.message);
  console.error('Hash data:', hashData);
}

console.log('================================'); 