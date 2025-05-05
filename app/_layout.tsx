/**
 * Root layout component for the application.
 */
import '@src/global/references';
import '@src/initialization/preload';

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Slot, SplashScreen } from 'expo-router';
import { initializePlatform, createInstance } from '@src/initialization';
import { AppThemeProvider } from '@src/providers/app/AppTheme';
import { Text } from 'react-native-paper';
import { Stack } from 'expo-router';

// Prevent splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

// Track initialization at module level to prevent loops
let isInitializing = false;
let initPromise: Promise<any> | null = null;

function getInitPromise() {
  if (!initPromise) {
    console.log('[App] Creating initialization promise');
    // Only create the promise once
    initPromise = (async () => {
      console.log('[App] Starting one-time system initialization...');
      
      // Initialize platform first
      await initializePlatform();
      
      // Then create authenticator (will reuse if exists)
      const auth = await createInstance();
      
      // Check auth state
      console.log(`[App] Auth state after creation: ${auth.authState?.currentState || 'undefined'}`);
      
      // Return auth for later use - model initialization happens after login
      return { auth };
    })();
  }
  return initPromise;
}

export default function RootLayout() {
  // Track auth state directly in the layout component
  const [authState, setAuthState] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<Error | null>(null);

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
        
        // Get initial auth state
        const initialState = auth.authState.currentState;
        console.log('[RootLayout] Setting initial auth state:', initialState);
        
        // Set auth state in component
        setAuthState(initialState);
        
        // Set up listener for future auth state changes
        unsubscribe = auth.authState.onStateChange((_, toState) => {
          console.log(`[RootLayout] Auth state changed to: ${toState}`);
          if (isMounted) {
            setAuthState(toState);
          }
        });
        
        // Hide splash screen
        await SplashScreen.hideAsync();
        
        // Mark initialization as complete
        if (isMounted) {
          setInitialized(true);
          console.log('[RootLayout] Initialization complete, component ready');
        }
        
      } catch (err) {
        console.error('[RootLayout] Initialization error:', err);
        if (isMounted) {
          setError(err as Error);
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
  if (!initialized) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  
  // Once initialized, render the app with the AppThemeProvider
  // We're NOT initializing models here - that happens after login in the auth routes
  return (
    <AppThemeProvider>
      <Stack>
        <Stack.Screen 
          name="index" 
          redirect={true} 
          options={{ headerShown: false }} 
        />
        <Stack.Screen 
          name="(tabs)" 
          redirect={!authState || authState !== 'logged_in'} 
          options={{ headerShown: false }} 
        />
        <Stack.Screen 
          name="(auth)" 
          redirect={authState === 'logged_in'} 
          options={{ headerShown: false }} 
        />
      </Stack>
    </AppThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16
  }
});