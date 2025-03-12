/**
 * StubChannelManagerTest.ts
 * 
 * A simple test file to verify the StubChannelManager works correctly.
 * This demonstrates the use of our StubChannelManager and verifies that
 * channel creation operations complete successfully instead of hanging.
 */

import StubChannelManager from '../models/stubs/StubChannelManager';

/**
 * Main test function to verify StubChannelManager functionality
 */
async function testStubChannelManager() {
  console.log('Starting StubChannelManager test...');
  
  // Create a simple mock LeuteModel for testing
  const mockLeuteModel = {
    // Minimal implementation to satisfy StubChannelManager
    init: async () => { console.log('Mock LeuteModel init called'); },
    me: async () => ({ 
      mainProfile: async () => ({ personId: 'test-person-id' }) 
    })
  };
  
  // Create our StubChannelManager instance
  console.log('Creating StubChannelManager instance...');
  const channelManager = new StubChannelManager(mockLeuteModel as any);
  
  try {
    // Initialize channel manager
    console.log('Initializing StubChannelManager...');
    await channelManager.init();
    
    // Test channel creation - this was hanging in the original implementation
    console.log('Testing channel creation...');
    const channelId = await channelManager.createChannel('test-channel');
    console.log(`Successfully created channel with ID: ${channelId}`);
    
    // Test getting channels
    console.log('Testing channels() method...');
    const channels = await channelManager.channels({ type: 'test-channel' });
    console.log(`Found ${channels.length} channels`);
    
    // Test storing and retrieving objects
    console.log('Testing object storage...');
    const testObject = {
      $type$: 'TestObject',
      id: 'test-id-1',
      name: 'Test Object',
      created: Date.now()
    };
    
    await channelManager.storeObject(testObject, channelId);
    console.log('Successfully stored test object');
    
    // Test object iteration
    console.log('Testing object iteration...');
    const iterator = await channelManager.objectIterator({
      channel: { id: channelId },
      type: 'TestObject'
    });
    
    let result = await iterator.next();
    while (!result.done) {
      console.log('Found object:', result.value.obj);
      result = await iterator.next();
    }
    
    // Test shutdown
    console.log('Testing shutdown...');
    await channelManager.shutdown();
    console.log('Successfully shut down StubChannelManager');
    
    console.log('All tests completed successfully!');
    return true;
  } catch (error) {
    console.error('Test failed:', error);
    return false;
  }
}

// This function can be exported for use in a test runner
// or called directly for manual testing
export default testStubChannelManager; 