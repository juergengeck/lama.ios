// ENABLE SPECIFIC debugging for pairing investigation
process.env.ONE_CORE_DEBUG = 'false';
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
process.env.DEBUG = 'one:*,ConnectionsModel*,LeuteConnectionsModule*,CommunicationServer*,CommServer*,IncomingConnection*,WebSocket*,chum*';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
process.env.MESSAGE_BUS_DEBUG = 'true';
process.env.CHANNEL_MANAGER_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';
process.env.ONE_CHUM_DEBUG = 'true';
process.env.ONE_PROTOCOL_DEBUG = 'true';
process.env.ONE_SYNC_DEBUG = 'false';
process.env.ONE_HANDSHAKE_DEBUG = 'true';
process.env.LLAMA_RN_DEBUG = 'false';
// CRITICAL: Enable WebSocket message bus debugging
process.env.ONE_WEBSOCKET_DEBUG = 'true';
process.env.ONE_WEBSOCKET_MESSAGE_DEBUG = 'true';
process.env.ONE_COMMSERVER_DEBUG = 'true';
process.env.ONE_COMMSERVER_LISTENER_DEBUG = 'true';
process.env.ONE_AUTHENTICATION_DEBUG = 'true';

// ✅ ENABLE ADDITIONAL PAIRING/CONNECTION DEBUGGING
process.env.ONE_PAIRING_DEBUG = 'true';
process.env.ONE_CONNECTION_DEBUG = 'true';
process.env.ONE_PLUGIN_DEBUG = 'true';
process.env.ONE_MESSAGE_ROUTING_DEBUG = 'true';

// MINIMAL filtering for pairing investigation - allow ALL connection debugging
const originalConsoleLog = console.log;
console.log = function(...args) {
  const msg = args[0];
  if (!msg || typeof msg !== 'string') {
    return originalConsoleLog.apply(console, args);
  }
  
  // ALWAYS SHOW: All connection, pairing, and debug info
  if (msg.includes('🏓') || msg.includes('CommServer') || msg.includes('connection') ||
      msg.includes('ping/pong') || msg.includes('ONLINE') || msg.includes('OFFLINE') ||
      msg.includes('🚨') || msg.includes('invitation') || msg.includes('pairing') ||
      msg.includes('[InviteManager]') || msg.includes('[InviteScreen]') ||
      msg.includes('WebSocket') || msg.includes('handshake') || msg.includes('DEBUG') ||
      msg.includes('one:') || msg.includes('INCOMING') || msg.includes('ERROR') ||
      msg.includes('🌐') || msg.includes('🔧') || msg.includes('⚠️') ||
      msg.includes('❌') || msg.includes('WARN') || msg.includes('Connection') ||
      // NEW: Always show message bus and websocket debugging
      msg.includes('[one.core/websocket]') || msg.includes('websocket') ||
      msg.includes('authentication') || msg.includes('register') || msg.includes('protocol') ||
      msg.includes('🔐') || msg.includes('📤') || msg.includes('📥') || 
      msg.includes('RECV') || msg.includes('SEND') || msg.includes('MSG') ||
      msg.includes('🔌') || msg.includes('🔗')) {
    return originalConsoleLog.apply(console, args);
  }
  
  // SKIP: Only the most spammy logs
  if (msg.includes('bundled') || msg.includes('iOS Bundled') ||
      msg.includes('[LLMManager]') || msg.includes('[SettingsStore]') ||
      msg.includes('[Storage]') || msg.includes('Storage streams') ||
      msg.includes('SecretKeyStorage')) {
    return;
  }
  
  // Show everything else (auth, errors, etc.)
  originalConsoleLog.apply(console, args);
};

// Import debug configuration first
import './src/config/debug';

// Initialize platform-specific code
import './src/platform';

// Register the root component
import { registerRootComponent } from 'expo';
import App from './App.js';

registerRootComponent(App);
