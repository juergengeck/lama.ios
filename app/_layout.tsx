/**
 * Root Layout Component
 * 
 * Handles the application's root layout structure.
 * Provides OneProvider context to child routes.
 */

import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as expoCrypto from 'expo-crypto';
import { AppState } from 'react-native';
import { Provider as PaperProvider, MD3DarkTheme, MD3LightTheme } from 'react-native-paper';
import '@refinio/one.core/lib/system/load-expo';
import { initializePlatform, createInstance } from '@src/initialization';
import { OneProvider } from '@src/providers/app';
import { ThemeProvider, useTheme } from '@src/providers/app/ThemeProvider';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';

// Keep the splash screen visible while we initialize
SplashScreen.preventAutoHideAsync();

/**
 * Ensures crypto is ready by attempting to use it
 */
async function ensureCryptoReady(): Promise<void> {
  try {
    await expoCrypto.getRandomValues(new Uint8Array(1));
  } catch (err) {
    console.error('[Layout] Crypto not ready:', err);
    throw err;
  }
}

/**
 * Root layout with theme-aware Paper Provider
 */
function ThemedLayout() {
  const { isDarkMode } = useTheme();
  const paperTheme = isDarkMode ? MD3DarkTheme : MD3LightTheme;

  return (
    <PaperProvider theme={paperTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      />
    </PaperProvider>
  );
}

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const [authenticator, setAuthenticator] = useState<MultiUser | null>(null);

  useEffect(() => {
    async function initialize() {
      try {
        console.log('[Layout] Starting initialization');
        
        // Wait for app to be active
        if (AppState.currentState !== 'active') {
          await new Promise<void>((resolve) => {
            const subscription = AppState.addEventListener('change', (nextState) => {
              if (nextState === 'active') {
                subscription.remove();
                resolve();
              }
            });
          });
        }
        console.log('[Layout] App is active');

        // Ensure crypto is ready
        await ensureCryptoReady();
        console.log('[Layout] expo-crypto ready');
        
        // Initialize platform and wait for crypto
        await initializePlatform();
        console.log('[Layout] Platform initialized');
        
        // Create authenticator instance
        const auth = await createInstance();
        console.log('[Layout] Authenticator created');
        
        // Store authenticator in state
        setAuthenticator(auth);
        
        // Hide splash screen now that we're ready
        await SplashScreen.hideAsync();
        setIsReady(true);
      } catch (err) {
        console.error('[Layout] Initialization failed:', err);
        if (err instanceof Error) {
          console.error('[Layout] Error stack:', err.stack);
        }
        throw err;
      }
    }

    initialize();
  }, []);

  if (!isReady || !authenticator) {
    return <View />; // Blank view while loading
  }

  return (
    <OneProvider authenticator={authenticator}>
      <ThemeProvider>
        <ThemedLayout />
      </ThemeProvider>
    </OneProvider>
  );
}