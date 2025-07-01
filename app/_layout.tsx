/**
 * Root layout component for the application.
 */
// CRITICAL: Import polyfill FIRST before any other code
import '@src/global/references';
// Import i18n configuration
import '../i18n';
// Import enhanced i18n config separately to load all translations
import '@src/i18n/config';

import React, { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
// Import the new singleton initializer
import { initializeApp } from '@src/initialization/singleton';
// We only need getAuthenticator now
import { getAuthenticator, attemptCredentialRestore } from '@src/initialization';
import { AppThemeProvider } from '@src/providers/app/AppTheme';
import { Text } from 'react-native-paper';
import { Stack } from 'expo-router';
import { AppModelProvider } from '@src/providers/app/AppModelProvider';
import { ErrorBoundary } from '@src/components/ErrorBoundary';
import { OneProvider } from '@src/providers/app/OneProvider';

// Prevent splash screen from auto-hiding
SplashScreen.preventAutoHideAsync().catch(e => {
  console.warn('[RootLayout] Error preventing splash screen from hiding:', e);
});

export default function RootLayout() {
  // Track auth state directly in the layout component
  const [authState, setAuthState] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [auth, setAuth] = useState<any>(null);
  
  // Single initialization effect - ONLY runs once 
  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    // The new, simplified initialization function
    async function initialize() {
      console.log('[RootLayout] Starting initial setup using singleton...');
      try {
        // 1. Run the singleton initializer. It runs only once.
        await initializeApp();
        if (!isMounted) return;

        // 2. Get the now-guaranteed-to-exist authenticator.
        const auth = getAuthenticator();
        if (!auth) {
          // This should never happen if initializeApp succeeded
          throw new Error('Authenticator not found after initialization.');
        }

        // 3. Attempt credential restoration (logic is unchanged)
        const initialState = auth.authState.currentState;
        console.log('[RootLayout] Initial auth state:', initialState);
        console.log('[RootLayout] SKIPPING automatic credential restoration for pairing testing');
        
        // 4. Set state and listeners (logic is unchanged)
        const finalState = auth.authState.currentState;
        console.log('[RootLayout] Final auth state after restoration:', finalState);
        
        setAuth(auth);
        setAuthState(finalState);
        
        unsubscribe = auth.authState.onStateChange.listen((_, toState) => {
          console.log(`[RootLayout] Auth state changed to: ${toState}`);
          if (isMounted) {
            setAuthState(toState);
          }
        });
        
        setInitialized(true);
        console.log('[RootLayout] Initialization complete, component ready');
        
      } catch (err) {
        console.error('[RootLayout] Initialization error:', err);
        if (isMounted) {
          setError(err as Error);
        }
      } finally {
        if (isMounted) {
          SplashScreen.hideAsync().catch(console.error);
        }
      }
    }
    
    initialize();
    
    return () => {
      console.log('[RootLayout] Cleanup - component unmounting');
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []); // Empty dependency array - only run once
  
  // Show error state if initialization failed
  if (error) {
    return (
      <View style={styles.container}>
        <Text>Error: {error.message}</Text>
      </View>
    );
  }
  
  // Show loading state until initialization completes
  if (!initialized || !auth) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Initializing...</Text>
      </View>
    );
  }

  // Log the rendering of the main app structure
  console.log('[RootLayout] Rendering app with auth state:', authState);

  return (
    <ErrorBoundary>
      <OneProvider authenticator={auth}>
        <AppModelProvider>
          <AppThemeProvider>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen
                name="index"
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="(tabs)"
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="(auth)"
                options={{
                  headerShown: false,
                  animation: 'fade',
                }}
              />
              <Stack.Screen
                name="(screens)"
                options={{
                  headerShown: false,
                  animation: 'slide_from_right',
                }}
              />
            </Stack>
          </AppThemeProvider>
        </AppModelProvider>
      </OneProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    gap: 12
  },
  loadingText: {
    marginTop: 8,
    fontSize: 16
  }
});