/**
 * Root Layout Component
 * 
 * Handles the application's root layout structure.
 * Provides OneProvider context to child routes.
 */

import { View, StyleSheet } from 'react-native';
import '@refinio/one.core/lib/system/load-expo';
import { initializePlatform, createInstance } from '@src/initialization';
import { OneProvider } from '@src/providers/app/OneProvider';
import { AppThemeProvider } from '@src/providers/app/AppTheme';
import { SettingsProvider } from '@src/providers/app/SettingsProvider';
import { NotificationProvider } from '@src/components/notification/SnackbarNotification';
import { useRouter, Slot, SplashScreen, Stack } from 'expo-router';
import { useState, useEffect } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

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
        // Initialize platform
        await initializePlatform();
        console.log('[Layout] Platform initialized');

        // Create authenticator instance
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

  return (
    <OneProvider authenticator={authenticator}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AppThemeProvider>
          <SettingsProvider>
            <NotificationProvider>
              <Stack screenOptions={{ headerShown: false }}>
                <Slot />
              </Stack>
            </NotificationProvider>
          </SettingsProvider>
        </AppThemeProvider>
      </GestureHandlerRootView>
    </OneProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000' // Match your splash screen color
  }
});