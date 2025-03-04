/**
 * Test script for QUIC transport implementation
 * 
 * This script tests our QUIC transport implementation to verify
 * that it correctly extends EventEmitter and has the required methods.
 */

import { setPlatformForQt, getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import { EventEmitter } from 'events';

// Test function to verify our changes
export function testQuicTransport() {
  try {
    // First, register our implementation
    setPlatformForQt(implementation);
    
    // Get the transport
    const transport = getQuicTransport();
    
    // Check if the transport exists
    if (!transport) {
      console.error('[TestQuic] No transport available');
      return false;
    }
    
    // For TypeScript compatibility when used in QuicModel, 
    // we need to use the 'any' type here
    const anyTransport = transport;
    
    // Check if the transport is an instance of EventEmitter
    const isEventEmitter = anyTransport instanceof EventEmitter;
    console.log('[TestQuic] Transport is an EventEmitter:', isEventEmitter);
    
    // Check for required methods from EventEmitter
    const hasOn = typeof anyTransport.on === 'function';
    const hasEmit = typeof anyTransport.emit === 'function';
    console.log('[TestQuic] Transport has on method:', hasOn);
    console.log('[TestQuic] Transport has emit method:', hasEmit);
    
    // Check for our added methods
    const hasSendBroadcast = typeof anyTransport.sendBroadcast === 'function';
    console.log('[TestQuic] Transport has sendBroadcast method:', hasSendBroadcast);
    
    // Check the transport type
    console.log('[TestQuic] Transport type:', anyTransport.type);
    
    // Test basic event functionality
    let eventTriggered = false;
    anyTransport.on('test', () => {
      console.log('[TestQuic] Test event received');
      eventTriggered = true;
    });
    
    // Emit the test event
    anyTransport.emit('test');
    
    console.log('[TestQuic] Event was triggered:', eventTriggered);
    
    // All checks passed
    console.log('[TestQuic] All checks completed');
    
    return hasOn && hasEmit && isEventEmitter && eventTriggered;
  } catch (error) {
    console.error('[TestQuic] Error during test:', error);
    return false;
  }
}

// Export for use in the app
export default {
  testQuicTransport
}; 