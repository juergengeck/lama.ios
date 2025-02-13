/**
 * Root Layout Component
 * 
 * Handles the application's root layout structure.
 * Provides OneProvider context to child routes.
 */

import React from 'react';
import { View, StyleSheet, Text } from 'react-native';
import '@refinio/one.core/lib/system/load-expo';
import { initializePlatform, createInstance } from '@src/initialization';
import { OneProvider } from '@src/providers/app/OneProvider';
import { AppThemeProvider, useTheme } from '@src/providers/app/AppTheme';
import { SettingsProvider } from '@src/providers/app/SettingsProvider';
import { Slot, SplashScreen } from 'expo-router';
import { useState, useEffect } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import i18n from '@src/i18n/config';
import { useInstance } from '@src/providers/app/useInstance';

// Prevent auto-hiding of splash screen
SplashScreen.preventAutoHideAsync();

// Global initialization state
let isGlobalInitializing = false;
let globalAuthenticator: MultiUser | undefined;

export default function RootLayout() {
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState<Error>();
  const [authenticator, setAuthenticator] = useState<MultiUser>();
  
  useEffect(() => {
    async function initialize() {
      // Prevent multiple initialization attempts
      if (isGlobalInitializing) {
        console.log('[Layout] Initialization already in progress');
        return;
      }

      if (globalAuthenticator) {
        console.log('[Layout] Using existing authenticator');
        setAuthenticator(globalAuthenticator);
        setIsInitialized(true);
        await SplashScreen.hideAsync();
        return;
      }

      isGlobalInitializing = true;

      try {
        console.log('[Layout] Starting initialization');
        
        // Wait for i18n to be ready
        if (!i18n.isInitialized) {
          console.log('[Layout] Waiting for i18n initialization');
          await new Promise<void>((resolve) => {
            i18n.on('initialized', () => {
              console.log('[Layout] i18n initialized');
              resolve();
            });
          });
        } else {
          console.log('[Layout] i18n already initialized');
        }
        
        // Initialize platform first
        await initializePlatform();
        console.log('[Layout] Platform initialized');
        
        // Create authenticator instance
        const auth = await createInstance();
        console.log('[Layout] Authenticator created');
        
        // Wait for auth state to be ready
        await new Promise<void>((resolve) => {
          let resolved = false;
          
          // Check current state first
          const currentState = auth.authState.currentState;
          console.log('[Layout] Initial auth state:', currentState);
          
          if (currentState === 'logged_out' && !resolved) {
            resolved = true;
            resolve();
          }
          
          const unsubscribe = auth.authState.onStateChange((fromState, toState) => {
            console.log(`[Layout] Auth state changed: ${fromState} -> ${toState}`);
            if (toState === 'logged_out' && !resolved) {
              resolved = true;
              unsubscribe();
              resolve();
            }
          });
        });
        
        console.log('[Layout] Auth state ready');
        globalAuthenticator = auth;
        setAuthenticator(auth);
        setIsInitialized(true);
        await SplashScreen.hideAsync();
      } catch (e) {
        console.error('[Layout] Initialization failed:', e);
        setError(e as Error);
        await SplashScreen.hideAsync();
      } finally {
        isGlobalInitializing = false;
      }
    }
    
    initialize();
  }, []);
  
  if (error) {
    return (
      <View style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Failed to initialize app:</Text>
          <Text style={styles.errorMessage}>{error.message}</Text>
        </View>
      </View>
    );
  }
  
  if (!isInitialized || !authenticator) {
    return null; // Keep splash screen visible
  }
  
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <OneProvider authenticator={authenticator}>
        <SettingsProvider>
          <AppThemeProvider>
            <Slot />
          </AppThemeProvider>
        </SettingsProvider>
      </OneProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1c1c1e', // Dark background
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#ff453a', // System red color
    marginBottom: 10,
  },
  errorMessage: {
    fontSize: 16,
    color: '#ebebf5', // Light text for dark mode
    textAlign: 'center',
  },
});