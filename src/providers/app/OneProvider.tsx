/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { getModel } from '@src/initialization';
import type { AppModel as Model } from '@src/models/AppModel';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator';
import { StyleSheet, ActivityIndicator, View, Text } from 'react-native';

/**
 * Context for sharing the model with child components
 */
export interface OneContext {
  model: Model;
  initialized: boolean;
}

export const OneContext = createContext<OneContext | null>(null);

/**
 * Props for OneProvider
 */
interface OneProviderProps extends PropsWithChildren {
  authenticator: Authenticator;
}

/**
 * OneProvider component - provides access to the app model
 * 
 * IMPORTANT: The model is ONLY available after login, as it requires
 * access to user storage which is encrypted until login completes.
 */
export function OneProvider({ authenticator, children }: OneProviderProps) {
  // Initialize model state to undefined
  const [model, setModel] = useState<Model | undefined>(undefined);
  const [initialized, setInitialized] = useState(false);
  
  // Log authentication state for debugging - only changes, not every check
  useEffect(() => {
    if (!authenticator || !authenticator.authState) return;
    
    // Only log the initial state, not on every render
    console.log(`[OneProvider] Initial auth state: ${authenticator.authState.currentState}`);
    
    // Listen for auth state changes - this will only log actual changes
    // onStateChange should always exist after MultiUser construction
    const unsubscribe = authenticator.authState.onStateChange.listen((_, newState) => {
      console.log(`[OneProvider] Auth state changed to: ${newState}`);
    });
    
    return () => {
      unsubscribe();
    };
  }, [authenticator]); // Remove authState.currentState dependency to avoid excessive logging
  
  // Try to get the model only when we're logged in
  useEffect(() => {
    // Skip if we already have a model
    if (model) return;
    
    // Skip if auth state is not ready or not logged in
    if (!authenticator || !authenticator.authState || authenticator.authState.currentState !== 'logged_in') {
      // Only log this once, not on every render
      if (!model) {
        console.log('[OneProvider] Not logged in or no auth state, cannot access model');
      }
      return;
    }
    
    console.log('[OneProvider] User is logged in, checking for model');
    
    // Check if model is available - it should be available after login completes
    // because the auth handler triggers model initialization
    const appModel = getModel();
    
    if (appModel) {
      console.log('[OneProvider] Model found after login, using it');
      setModel(appModel);
    } else {
      console.log('[OneProvider] No model available yet after login');
    }
  }, [authenticator, authenticator?.authState?.currentState, model]);
  
  // Listen for the model's onReady event to know when it's fully initialized
  useEffect(() => {
    if (!model) return;

    // Check initial state
    if (model.isInitialized) {
      setInitialized(true);
      return;
    }
    
    // Debug the onReady property
    console.log('[OneProvider] 🔍 Debugging model.onReady:', {
      hasOnReady: !!model.onReady,
      onReadyType: typeof model.onReady,
      hasListen: !!model.onReady?.listen,
      listenType: typeof model.onReady?.listen,
      modelConstructor: model.constructor.name
    });
    
    // Check if onReady exists and has listen method
    if (!model.onReady || typeof model.onReady.listen !== 'function') {
      console.error('[OneProvider] ❌ model.onReady is not properly initialized:', model.onReady);
      return;
    }
    
    // Listen for the onReady event
    const unsubscribe = model.onReady.listen(() => {
      console.log('[OneProvider] ✅ AppModel reported it is initialized.');
      setInitialized(true);
    });

    return () => unsubscribe();
  }, [model]);
  
  // If not logged in, render children without context to allow login flow
  if (authenticator.authState?.currentState !== 'logged_in') {
    // Reduce logging noise - only log when state changes, not on every render
    return <>{children}</>;
  }
  
  // If logged in but no model, show loading (should be brief or non-existent)
  if (!model) {
    // Reduce logging noise
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.text}>Accessing user data...</Text>
      </View>
    );
  }
  
  // Render children with model context when everything is ready
  // Reduce logging noise - only log meaningful state changes
  return (
    <OneContext.Provider value={{ model, initialized }}>
      {children}
    </OneContext.Provider>
  );
}

// Hook for child components to get the model from context
export function useModel(): OneContext {
  const context = useContext(OneContext);
  if (!context) {
    throw new Error('No model available - you may be trying to access the model before login is complete');
  }
  return context;
}

// Error boundary component for catching errors in child components
class ModelErrorWrapper extends React.Component<PropsWithChildren, { hasError: boolean }> {
  constructor(props: PropsWithChildren) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    // Update state so the next render will show the fallback UI
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log the error to the console
    console.error('[ModelErrorWrapper] Error in child component:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      // Fallback UI when an error occurs
      return (
        <View style={styles.container}>
          <Text style={styles.text}>Component Error</Text>
          <Text style={styles.debug}>Error accessing model in logged out state</Text>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16
  },
  text: {
    marginTop: 16,
    fontSize: 16
  },
  debug: {
    marginTop: 8,
    fontSize: 12,
    color: '#888'
  }
}); 