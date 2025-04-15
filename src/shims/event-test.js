// Test script to verify EventEmitter availability
console.log('=== EventEmitter Availability Test ===');

// Import our shim first to make sure it's loaded
import '../shims/events.js';

// Test global availability
console.log('Global EventEmitter available:', typeof global !== 'undefined' && !!global.EventEmitter);
if (typeof global !== 'undefined' && global.EventEmitter) {
  console.log('  Global EventEmitter constructor name:', global.EventEmitter.name);
}

// Test globalThis availability
console.log('GlobalThis EventEmitter available:', typeof globalThis !== 'undefined' && !!globalThis.EventEmitter);
if (typeof globalThis !== 'undefined' && globalThis.EventEmitter) {
  console.log('  GlobalThis EventEmitter constructor name:', globalThis.EventEmitter.name);
}

// Test require availability
try {
  const eventsModule = require('events');
  console.log('Require events result:', !!eventsModule);
  console.log('  Events module has EventEmitter:', !!eventsModule.EventEmitter);
  if (eventsModule.EventEmitter) {
    console.log('  Required EventEmitter constructor name:', eventsModule.EventEmitter.name);
  }
} catch (error) {
  console.error('Failed to require events:', error);
}

// Test direct import availability
try {
  const { EventEmitter } = require('events');
  console.log('Direct require EventEmitter result:', !!EventEmitter);
  if (EventEmitter) {
    console.log('  Direct EventEmitter constructor name:', EventEmitter.name);
  }
} catch (error) {
  console.error('Failed to direct require EventEmitter:', error);
}

// Test instance creation
try {
  const EventEmitter = global.EventEmitter || globalThis.EventEmitter || require('events').EventEmitter;
  const emitter = new EventEmitter();
  console.log('Created EventEmitter instance successfully:', !!emitter);
  console.log('  Instance methods available:',
    'on' in emitter,
    'emit' in emitter,
    'addListener' in emitter,
    'removeListener' in emitter);
  
  // Test basic functionality
  let testPassed = false;
  emitter.once('test', () => {
    console.log('  Event handler executed successfully');
    testPassed = true;
  });
  
  emitter.emit('test');
  console.log('  Event emitted, handler executed:', testPassed);
} catch (error) {
  console.error('Failed to test EventEmitter instance:', error);
}

console.log('=== EventEmitter Test Complete ==='); 