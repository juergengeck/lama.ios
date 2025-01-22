// Import platform loader first
import '@refinio/one.core/lib/system/load-expo';
import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform';

// Minimal entry point
import { registerRootComponent } from 'expo';
import { ExpoRoot } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { startLogger } from '@refinio/one.core/lib/logger';

// Keep splash screen visible during initialization
SplashScreen.preventAutoHideAsync().catch(console.warn);

// Early error handlers
const errorHandler = (error) => {
  console.error('[Entry] Global error:', error);
  console.warn('[Entry] Global error:', error); // Warnings show up more reliably
  if (error.stack) {
    console.error('[Entry] Error stack:', error.stack);
    console.warn('[Entry] Error stack:', error.stack);
  }
};

// Set up global error handler
if (global.ErrorUtils) {
  global.ErrorUtils.setGlobalHandler(errorHandler);
  console.log('[SUPER_EARLY] Global error handler set');
}

// Initialize logger early
startLogger({
  includeInstanceName: false,
  includeTimestamp: true,
  types: ['error', 'alert', 'log', 'debug']
});

// Ensure platform is loaded before registering root
ensurePlatformLoaded().then(() => {
  // Register root component
  registerRootComponent(ExpoRoot);
}).catch(errorHandler); 