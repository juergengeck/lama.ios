// Disable all logging as early as possible
// This must come before any imports to ensure no logging is enabled
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = 'one:models:channel*,one:*:channel*,-*';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'false';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
// Enable llama debugging for troubleshooting
process.env.LLAMA_RN_DEBUG = 'true';

// Enable native logging for standard Llama.rn module
import { LlamaBridge } from './src/utils/llamaRNBridge';
if (LlamaBridge) {
  try {
    // Standard llama.rn module - toggleNativeLog may not exist
    // Only call if it exists
    if (typeof LlamaBridge.toggleNativeLog === 'function') {
      LlamaBridge.toggleNativeLog(true).catch((err) => {
        console.warn('[index.js] Failed to enable Llama native logging:', err);
      });
    } else {
      console.log('[index.js] Using standard llama.rn module (toggleNativeLog not available)');
    }
  } catch (err) {
    console.warn('[index.js] Error initializing Llama logging:', err);
  }
}

// Override console.log for [Storage] logs, but allow channel logs
const originalConsoleLog = console.log;
console.log = function(...args) {
  // Skip any [Storage] logs, but allow channel-related logs
  if (args[0] && typeof args[0] === 'string' && 
      (args[0].includes('[Storage]') || 
       args[0].includes('[STORAGE]') || 
       args[0].includes('Storage]')) &&
      !args[0].includes('channel') &&
      !args[0].includes('Channel')) {
    return;
  }
  originalConsoleLog.apply(console, args);
};

// Import debug configuration first
import './src/config/debug';

// Import load-expo.js to initialize platform - MUST come before any native module access
import '@refinio/one.core/lib/system/load-expo';

// Initialize platform-specific code
import './src/platform';

// Register the root component
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
