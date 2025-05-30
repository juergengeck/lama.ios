// Enable comprehensive one.core debugging for troubleshooting
process.env.ONE_CORE_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
process.env.ONE_CORE_NETWORK_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = 'one:*,chum:*,websocket:*,connection:*,handshake:*';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
process.env.MESSAGE_BUS_DEBUG = 'true';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
// Enable comprehensive network debugging
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';
process.env.ONE_CHUM_DEBUG = 'true';
process.env.ONE_PROTOCOL_DEBUG = 'true';
process.env.ONE_SYNC_DEBUG = 'true';
process.env.ONE_HANDSHAKE_DEBUG = 'true';
// Enable llama debugging for troubleshooting
process.env.LLAMA_RN_DEBUG = 'true';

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
import App from './App.js';

registerRootComponent(App);
