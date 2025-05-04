/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React, { useState, useEffect, useMemo, useContext } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import type { Model } from '@refinio/one.models/lib/models/Model.js';
import { getModel, initModel } from '@src/initialization'; // Ensure initModel is exported from here
import { ActivityIndicator, View } from 'react-native'; // For loading state

interface OneContextType {
  authenticator: MultiUser;
  model: Model | undefined;
  // isInitializing: boolean; // We'll derive this or handle it internally
}

const OneContext = React.createContext<OneContextType | null>(null);

export const useOne = () => {
  const context = useContext(OneContext);
  if (!context) {
    throw new Error('useOne must be used within OneProvider');
  }
  return context;
};

interface OneProviderProps {
  authenticator: MultiUser;
  children: React.ReactNode;
}

export function OneProvider({ authenticator, children }: OneProviderProps) {
  // Initialize model state to undefined initially
  const [model, setModel] = useState<Model | undefined>(undefined);
  // Track if the *initial* model setup (post-login) is complete
  const [isModelReady, setIsModelReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const handleLogin = async () => {
      console.log('[OneProvider] Auth state changed, attempting to initialize model...');
      setIsModelReady(false); // Mark as not ready while initializing
      try {
        // Directly use the passed authenticator
        // initModel should handle storage initialization internally or be called after storage is ready
        // We assume the onLogin handler in initialization/index.ts handles storage
        const initializedModel = await initModel(authenticator);
        if (isMounted) {
          setModel(initializedModel);
          setIsModelReady(true);
          console.log('[OneProvider] Model initialized successfully.');
        }
      } catch (error) {
        console.error('[OneProvider] Failed to initialize model after auth change:', error);
        if (isMounted) {
          setModel(undefined); // Ensure model is undefined on error
          setIsModelReady(false); // Stay not ready
          // TODO: Handle initialization error appropriately (e.g., show error message)
        }
      }
    };

    const handleLogout = () => {
      console.log('[OneProvider] Auth state changed to logged out.');
       if (isMounted) {
           setModel(undefined);
           setIsModelReady(false); // Reset readiness on logout
       }
    };

    // Subscribe to auth state changes
    unsubscribe = authenticator.authState.onStateChange((newState) => {
      if (newState === 'logged_in') {
        // Check if model is already set (might happen on initial load if already logged in)
        const currentModel = getModel(); // Check synchronous state first
        if (currentModel) {
             if (isMounted) {
                setModel(currentModel);
                setIsModelReady(true);
                console.log('[OneProvider] Model already available on auth state change to logged_in.');
            }
        } else {
            handleLogin(); // Initialize if not already available
        }
      } else {
        handleLogout();
      }
    });

    // Initial check: if already logged in, try to initialize immediately
    const initialState = authenticator.authState.currentState;
    if (initialState === 'logged_in') {
        const currentModel = getModel(); // Check synchronous state first
        if (currentModel) {
             setModel(currentModel);
             setIsModelReady(true);
             console.log('[OneProvider] Initial state is logged_in, model already available.');
        } else {
            console.log('[OneProvider] Initial state is logged_in, initializing model...');
            handleLogin();
        }
    } else {
         setIsModelReady(false); // Not logged in initially, so not ready
    }

    return () => {
      isMounted = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [authenticator]); // Rerun if authenticator instance changes

  const value = useMemo(() => ({
    authenticator,
    model,
    // isInitializing: !isModelReady // Expose if needed, but better to block rendering
  }), [authenticator, model]);

  // Add log before returning Provider
  console.log(`[OneProvider] Rendering Provider. isModelReady: ${isModelReady}, model defined: ${!!model}`);

  // Render children only when the model is ready
  if (!isModelReady && authenticator.authState.currentState === 'logged_in') {
     // Show a loading indicator while initializing after login
     console.log('[OneProvider] Waiting for model initialization...');
     return (
       <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
         <ActivityIndicator size="large" />
       </View>
     );
   }
  
   if (!model && authenticator.authState.currentState === 'logged_in') {
        // This case might indicate an initialization error occurred
        console.error('[OneProvider] Logged in but model is not available. Check initialization logs.');
        // Render an error state or null? For now, null to prevent crash.
        return null; 
   }

  // If not logged in, or if model is ready, render children
  return (
    <OneContext.Provider value={value}>
      {children}
    </OneContext.Provider>
  );
}

export default OneProvider; 