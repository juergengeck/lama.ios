/**
 * Root layout component for the application.
 * 
 * Settings initialization flow:
 * 1. Early settings (language, theme) are loaded directly from SecureStore in
 *    the AppThemeProvider and SettingsProvider components.
 * 2. Platform and authenticator are initialized.
 * 3. When propertyTree becomes available, current settings are simply written to
 *    the propertyTree to ensure consistency.
 */

// Import global references first - must be loaded before anything else
import '@src/global/references';

// Import preload module to ensure critical classes are loaded
import '@src/initialization/preload';

import { AppState, View, StyleSheet } from 'react-native';
import { initializePlatform, createInstance } from '@src/initialization';
import { OneProvider } from '@src/providers/app';
import { AppThemeProvider } from '@src/providers/app/AppTheme';
import { SettingsProvider } from '@src/providers/app/SettingsProvider';
import { NotificationProvider } from '@src/components/notification/SnackbarNotification';
import { useRouter, Slot, SplashScreen } from 'expo-router';
import { useState, useEffect } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';

// Prevent auto-hiding of splash screen
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [authenticator, setAuthenticator] = useState<MultiUser | null>(null);
  const [isReady, setIsReady] = useState(false);
  const router = useRouter();

  // Initialize the app
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        console.log('[Layout] Starting application initialization');
        
        // Initialize platform - this will be idempotent
        await initializePlatform();
        console.log('[Layout] Platform initialized');

        // Create authenticator instance - this will also check if platform
        // needs initialization first
        const auth = await createInstance();
        if (mounted) {
          setAuthenticator(auth);
          console.log('[Layout] Authenticator created');
          setIsReady(true);
          // Hide splash screen after everything is ready
          await SplashScreen.hideAsync();
        }
      } catch (error) {
        console.error('[Layout] Initialization failed:', error);
        if (error instanceof Error) {
          console.error('[Layout] Error stack:', error.stack);
        }
        setIsReady(true);
        await SplashScreen.hideAsync();
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, []);

  // Handle auth state changes
  useEffect(() => {
    if (!authenticator || !isReady) return;

    const unsubscribe = authenticator.authState.onStateChange((_fromState, toState) => {
      if (toState === 'logged_in') {
        router.replace('/(tabs)');
      } else {
        router.replace('/(auth)');
      }
    });

    // Initial auth check
    const currentState = authenticator.authState.currentState;
    if (currentState === 'logged_in') {
      router.replace('/(tabs)');
    } else {
      router.replace('/(auth)');
    }

    return () => unsubscribe();
  }, [authenticator, isReady]);

  if (!authenticator || !isReady) {
    return <View style={styles.container} />; // Clean loading state
  }

  console.log('[RootLayout] Rendering OneProvider');
  return (
    <OneProvider authenticator={authenticator}>
      <AppThemeProvider>
        {/* <SettingsProvider> */}
          <NotificationProvider>
            <Slot />
          </NotificationProvider>
        {/* </SettingsProvider> */}
      </AppThemeProvider>
    </OneProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000' // Match your splash screen color
  }
});