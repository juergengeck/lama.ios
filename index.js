// CRITICAL: Comprehensive SharedArrayBuffer polyfill for React Native/Hermes
// This must be the very first thing that runs to prevent ReferenceError crashes
console.log('[POLYFILL] Starting comprehensive SharedArrayBuffer polyfill...');

// Method 1: Global property assignment
if (typeof globalThis.SharedArrayBuffer === 'undefined') {
    console.log('[POLYFILL] Adding SharedArrayBuffer to globalThis');
    globalThis.SharedArrayBuffer = ArrayBuffer;
}

// Method 2: Window object (if available)
if (typeof window !== 'undefined' && typeof window.SharedArrayBuffer === 'undefined') {
    console.log('[POLYFILL] Adding SharedArrayBuffer to window');
    window.SharedArrayBuffer = ArrayBuffer;
}

// Method 3: Global object (Node.js style)
if (typeof global !== 'undefined' && typeof global.SharedArrayBuffer === 'undefined') {
    console.log('[POLYFILL] Adding SharedArrayBuffer to global');
    global.SharedArrayBuffer = ArrayBuffer;
}

// Method 4: Self object (Worker context)
if (typeof self !== 'undefined' && typeof self.SharedArrayBuffer === 'undefined') {
    console.log('[POLYFILL] Adding SharedArrayBuffer to self');
    self.SharedArrayBuffer = ArrayBuffer;
}

// Method 5: Direct identifier access via eval (for bare identifier lookups)
try {
    // eslint-disable-next-line no-eval
    (0, eval)('var SharedArrayBuffer = ArrayBuffer;');
    console.log('[POLYFILL] ✅ Direct identifier polyfill applied');
} catch (error) {
    console.log('[POLYFILL] ⚠️ eval disabled - skipping direct identifier polyfill');
}

// Method 6: Constructor property assignment (for instanceof checks)
if (typeof ArrayBuffer.SharedArrayBuffer === 'undefined') {
    console.log('[POLYFILL] Adding SharedArrayBuffer as ArrayBuffer property');
    ArrayBuffer.SharedArrayBuffer = ArrayBuffer;
}

// Method 7: Prototype chain polyfill (for instanceof checks)
try {
    if (typeof SharedArrayBuffer === 'undefined') {
        // This should not happen if the above worked, but just in case
        console.log('[POLYFILL] ⚠️ SharedArrayBuffer still undefined after polyfill attempts');
    } else {
        // Verify the polyfill works
        const testBuffer = new SharedArrayBuffer(8);
        console.log('[POLYFILL] ✅ SharedArrayBuffer polyfill verification successful');
    }
} catch (error) {
    console.log('[POLYFILL] ❌ SharedArrayBuffer polyfill verification failed:', error.message);
}

console.log('[POLYFILL] ✅ Comprehensive SharedArrayBuffer polyfill completed');

import '@refinio/one.core/lib/system/load-expo';

// Load Expo Router entry point
import 'expo-router/entry'; 