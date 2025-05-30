/**
 * Root layout component for the application.
 */
import '@src/global/references';
import '@src/initialization/preload';
// Import i18n configuration
import '../i18n';
// Import enhanced i18n config separately to load all translations
import '@src/i18n/config';

import React, { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { initializePlatform, createInstance, getAuthenticator, attemptCredentialRestore } from '@src/initialization';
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

// Track initialization at module level to prevent loops
let isInitializing = false;
let initPromise: Promise<any> | null = null;

// This function gets the init promise or creates it if it doesn't exist
function getInitPromise() {
  if (!initPromise) {
    console.log('[App] Creating initialization promise');
    // Only create the promise once
    initPromise = (async () => {
      console.log('[App] Starting one-time system initialization...');
      
      try {
        // Initialize platform first
        await initializePlatform();
        
        // Then create authenticator (will reuse if exists)
        const auth = await createInstance();
        
        // Check auth state
        console.log(`[App] Auth state after creation: ${auth.authState?.currentState || 'undefined'}`);
        
        // Return auth for later use - model initialization happens after login
        return { auth };
      } catch (error) {
        console.error('[App] Initialization error:', error);
        throw error; // Re-throw to be caught by the caller
      }
    })();
  }
  return initPromise;
}

export default function RootLayout() {
  // Track auth state directly in the layout component
  const [authState, setAuthState] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [auth, setAuth] = useState<any>(null);
  
  // Single initialization effect - ONLY runs once 
  useEffect(() => {
    // Guard against multiple initializations
    if (isInitializing) {
      console.log('[RootLayout] Already initializing, skipping');
      return;
    }
    
    isInitializing = true;
    console.log('[RootLayout] Starting initial setup');
    
    let unsubscribe: (() => void) | undefined;
    let isMounted = true;

    // Initialize only once
    async function initialize() {
      try {
        console.log('[RootLayout] Running initialization once');
        
        // Get auth from the promise
        const { auth } = await getInitPromise();
        if (!isMounted) return;
        
        // Attempt credential restoration if not already logged in
        const initialState = auth.authState.currentState;
        console.log('[RootLayout] Initial auth state:', initialState);
        
        // TEMPORARILY DISABLED: Skip automatic credential restoration for pairing testing
        // This forces the app to show the login screen instead of auto-logging in
        console.log('[RootLayout] SKIPPING automatic credential restoration for pairing testing');
        /*
        if (initialState !== 'logged_in') {
          console.log('[RootLayout] Attempting credential restoration...');
          try {
            const restored = await attemptCredentialRestore(auth);
            if (restored) {
              console.log('[RootLayout] Credential restoration successful');
            } else {
              console.log('[RootLayout] No valid stored credentials found');
            }
          } catch (error) {
            console.error('[RootLayout] Credential restoration failed:', error);
          }
        }
        */
        
        // Get final auth state after potential restoration
        const finalState = auth.authState.currentState;
        console.log('[RootLayout] Final auth state after restoration:', finalState);
        
        // Set auth instance for OneProvider
        setAuth(auth);
        
        // Set auth state in component
        setAuthState(finalState);
        
        // Set up listener for future auth state changes
        unsubscribe = auth.authState.onStateChange.listen((_, toState) => {
          console.log(`[RootLayout] Auth state changed to: ${toState}`);
          if (isMounted) {
            setAuthState(toState);
          }
        });
        
        // Mark initialization as complete
        if (isMounted) {
          setInitialized(true);
          console.log('[RootLayout] Initialization complete, component ready');
        }
        
      } catch (err) {
        console.error('[RootLayout] Initialization error:', err);
        if (isMounted) {
          setError(err as Error);
        }
      } finally {
        // Always try to hide the splash screen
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