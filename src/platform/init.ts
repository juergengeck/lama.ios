import { debugCriticalModules } from '../utils/nativeModuleDebug';
import { initializeQuicTransport } from '../models/network/setup';

/**
 * Initialize the platform for the current system
 */
export async function initPlatform() {
  console.log('[Initialization] Starting platform initialization');
  
  // Check native module availability early
  if (__DEV__) {
    console.log('[Initialization] Checking critical native modules');
    const moduleResults = debugCriticalModules();
    const missingModules = moduleResults.filter(r => r.status === 'missing');
    if (missingModules.length > 0) {
      console.warn('[Initialization] Some critical native modules are missing:', 
        missingModules.map(m => m.name).join(', '));
    }
  }
  
  // QUIC transport initialization
  console.log('[Initialization] Initializing QUIC transport');
  try {
    await initializeQuicTransport();
    console.log('[Initialization] QUIC transport initialized');
  } catch (error) {
    console.error('[Initialization] Failed to initialize QUIC transport:', error);
  }

  // ... rest of existing initialization code ...
} 