/**
 * AppModelProvider Component
 * 
 * Simplified provider that directly manages AppModel initialization and access.
 * Replaces the previous OneProvider with a simpler pattern.
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { ActivityIndicator, View } from 'react-native';
import { initModel, getModel } from '@src/initialization';
import { AppModel } from '@src/models/AppModel';

// Create a context for the AppModel
const AppModelContext = createContext<{
  appModel: AppModel | null;
  isInitializing: boolean;
  authenticator: MultiUser;
} | null>(null);

// Hook to access the AppModel
export const useAppModel = () => {
  const context = useContext(AppModelContext);
  if (!context) {
    throw new Error('useAppModel must be used within an AppModelProvider');
  }
  return context;
};

interface AppModelProviderProps {
  authenticator: MultiUser;
  children: React.ReactNode;
}

export function AppModelProvider({ authenticator, children }: AppModelProviderProps) {
  const [appModel, setAppModel] = useState<AppModel | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);

  // Initialize the model when authentication state changes
  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const handleLogin = async () => {
      console.log('[AppModelProvider] Auth state is logged_in, initializing AppModel');
      setIsInitializing(true);
      
      try {
        // Try to get the existing model first
        let model = getModel() as AppModel | undefined;
        
        // If not available, initialize it
        if (!model) {
          console.log('[AppModelProvider] Model not available, initializing');
          model = await initModel(authenticator) as AppModel;
          console.log('[AppModelProvider] Model initialized successfully');
        } else {
          console.log('[AppModelProvider] Using existing initialized model');
        }
        
        // Set the model in state if component is still mounted
        if (isMounted) {
          setAppModel(model);
          setIsInitializing(false);
        }
      } catch (error) {
        console.error('[AppModelProvider] Failed to initialize model:', error);
        if (isMounted) {
          setAppModel(null);
          setIsInitializing(false);
        }
      }
    };

    const handleLogout = () => {
      console.log('[AppModelProvider] Auth state changed to logged_out');
      if (isMounted) {
        setAppModel(null);
        setIsInitializing(false);
      }
    };

    // Listen for auth state changes
    unsubscribe = authenticator.authState.onStateChange((fromState, toState) => {
      console.log(`[AppModelProvider] Auth state changed from ${fromState} to ${toState}`);
      if (toState === 'logged_in') {
        handleLogin();
      } else if (toState === 'logged_out') {
        handleLogout();
      }
    });

    // Check initial state
    if (authenticator.authState.currentState === 'logged_in') {
      handleLogin();
    }

    return () => {
      isMounted = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [authenticator]);

  // Log model availability for debugging
  console.log(`[AppModelProvider] Rendering provider. appModel: ${!!appModel}, isInitializing: ${isInitializing}`);

  // Show loading state during initialization
  if (isInitializing && authenticator.authState.currentState === 'logged_in') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  // Provide the model to children
  return (
    <AppModelContext.Provider 
      value={{ 
        appModel, 
        isInitializing,
        authenticator
      }}
    >
      {children}
    </AppModelContext.Provider>
  );
} 