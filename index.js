// Keep this file clean - only essential, app-wide setup.

// Use a single, focused DEBUG flag to prevent log duplication
process.env.DEBUG = 'ConnectionsModel*,PairingManager*,CommunicationServerListener*,ConnectionRouteManager*,LeuteConnectionsModule*';

// Disable all other potentially conflicting flags
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'false';
process.env.ONE_MODELS_INTERNAL_DEBUG = 'false'; // Critical to prevent internal duplication
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
process.env.ONE_MODELS_MESSAGE_BUS_DEBUG = 'false';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';

// ✅ ENABLE ESSENTIAL PAIRING/CONNECTION DEBUGGING ONLY
process.env.ONE_PAIRING_DEBUG = 'true';
process.env.ONE_CONNECTION_DEBUG = 'true';
process.env.ONE_PLUGIN_DEBUG = 'false';
process.env.ONE_MESSAGE_ROUTING_DEBUG = 'false';

// MINIMAL filtering - show only essential app events and errors
const originalConsoleLog = console.log;
console.log = function(...args) {
  const msg = args[0];
  if (!msg || typeof msg !== 'string') {
    return originalConsoleLog.apply(console, args);
  }
  
  // ALWAYS SHOW: Critical app events, errors, and pairing
  if (msg.includes('ERROR') || msg.includes('❌') || msg.includes('WARN') || msg.includes('⚠️') ||
      msg.includes('🚨') || msg.includes('invitation') || msg.includes('pairing') ||
      msg.includes('[InviteManager]') || msg.includes('[InviteScreen]') ||
      msg.includes('🔐') || msg.includes('trust') || msg.includes('contact') ||
      msg.includes('[ContactCreationService]') || msg.includes('Connection') ||
      msg.includes('[AppModel]') || msg.includes('Initialization') ||
      msg.includes('🎉') || msg.includes('✅') || msg.includes('🔗') ||
      msg.includes('[Login]') || msg.includes('[TopicList]') ||
      msg.includes('Auth state') || msg.includes('logged_in')) {
    return originalConsoleLog.apply(console, args);
  }
  
  // SKIP: Verbose debugging and bundling info
  if (msg.includes('bundled') || msg.includes('iOS Bundled') ||
      msg.includes('[lama]') || msg.includes('debug') || msg.includes('log ') ||
      msg.includes('ChannelManager') || msg.includes('mergeObjects') ||
      msg.includes('VersionTree') || msg.includes('diffObjects') ||
      msg.includes('Expo/Promise') || msg.includes('SERIALIZE:EXPO') ||
      msg.includes('[LLMManager]') || msg.includes('[SettingsStore]') ||
      msg.includes('Storage streams') || msg.includes('SecretKeyStorage') ||
      msg.includes('singleChannelObjectIterator') || msg.includes('entryIterator') ||
      msg.includes('mergeIteratorMostCurrent') || msg.includes('getMatchingChannelInfos') ||
      msg.includes('CHANNEL_INSTANCE') || msg.includes('CHANNEL_CONTENT')) {
    return;
  }
  
  // Show everything else (important app events)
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
