#!/usr/bin/env node

/**
 * Test script to trigger CommServer connection with enhanced tracing
 * This will help us see exactly what happens with one.models functions
 */

console.log('🚀 Starting CommServer tracing test...');

// Simulate the CommServer authentication flow to see our enhanced tracing
async function testCommServerTrace() {
  try {
    console.log('📡 Testing CommServer protocol with enhanced tracing...');
    
    // Import our CommServerProtocol
    const { CommServerProtocol } = await import('./src/models/network/CommServerProtocol.ts');
    
    console.log('✅ CommServerProtocol imported successfully');
    
    const protocol = new CommServerProtocol();
    
    // Set up a dummy identity for testing
    const dummyPublicKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const dummyPersonId = 'sha256:1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';
    
    protocol.setMyIdentity(dummyPublicKey, dummyPersonId);
    
    // Simulate an authentication_request message
    const authRequest = {
      command: 'authentication_request',
      challenge: 'dGVzdCBjaGFsbGVuZ2UgZGF0YSBmb3IgdHJhY2luZyBwdXJwb3NlcyBvbmx5', // base64 test data
      publicKey: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'
    };
    
    console.log('🔍 Sending authentication_request to see enhanced tracing...');
    const response = await protocol.handleMessage(authRequest, 'test-connection-id');
    
    console.log('✅ Authentication response created:', {
      command: response.command,
      responseType: typeof response.response,
      responseLength: response.response?.length,
      responseConstructor: response.response?.constructor?.name
    });
    
  } catch (error) {
    console.error('❌ Test failed:', error);
    console.error('Error details:', {
      name: error.name,
      message: error.message,
      stack: error.stack?.split('\n').slice(0, 10)
    });
  }
}

// Run the test
testCommServerTrace().then(() => {
  console.log('🏁 CommServer tracing test completed');
  process.exit(0);
}).catch((error) => {
  console.error('💥 Test crashed:', error);
  process.exit(1);
}); 