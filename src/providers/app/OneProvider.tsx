/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React, { useContext } from 'react';
import { OneContext, type OneContextType } from './OneContext';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { getModel } from '@src/initialization';
import type { AppModel } from '@src/models/AppModel';

interface OneProviderProps {
  authenticator: MultiUser;
  children: React.ReactNode;
}

/**
 * Hook to access the One context
 * @returns OneContextType containing authenticator, model, and initialization state
 * @throws Error if used outside of OneProvider
 */
export function useOne(): OneContextType {
  const context = useContext(OneContext);
  if (!context) {
    throw new Error('useOne must be used within a OneProvider');
  }
  return context;
}

export function OneProvider({ authenticator, children }: OneProviderProps) {
  const [model, setModel] = React.useState<AppModel | undefined>(undefined);
  const [isInitializing, setIsInitializing] = React.useState(true);

  // Update model state when auth state changes
  React.useEffect(() => {
    console.log('[OneProvider] Setting up auth state handler');
    let mounted = true;

    const unsubscribe = authenticator.authState.onStateChange(async (fromState, toState) => {
      console.log(`[OneProvider] Auth state changed: ${fromState} -> ${toState}`);
      
      if (!mounted) return;

      if (toState === 'logged_in') {
        try {
          setIsInitializing(true);
          const currentModel = getModel();
          console.log('[OneProvider] Got model after login:', currentModel ? 'exists' : 'null');
          
          if (currentModel) {
            // Wait for model to be fully initialized
            if (currentModel.state.currentState !== 'Initialised') {
              await new Promise<void>((resolve) => {
                const unsub = currentModel.state.onStateChange.listen((state) => {
                  if (state === 'Initialised') {
                    unsub();
                    resolve();
                  }
                });
              });
            }
            if (mounted) {
              setModel(currentModel);
              setIsInitializing(false);
            }
          } else {
            if (mounted) {
              setIsInitializing(false);
            }
          }
        } catch (err) {
          console.error('[OneProvider] Error during model initialization:', err);
          if (mounted) {
            setIsInitializing(false);
          }
        }
      } else if (toState === 'logged_out' || toState === 'logging_out') {
        console.log('[OneProvider] Clearing model due to logout');
        if (mounted) {
          setModel(undefined);
          setIsInitializing(false);
        }
      }
    });

    // Check initial state
    const currentState = authenticator.authState.currentState;
    console.log('[OneProvider] Initial auth state:', currentState);
    if (currentState === 'logged_in') {
      const currentModel = getModel();
      console.log('[OneProvider] Got model on init:', currentModel ? 'exists' : 'null');
      setModel(currentModel);
    }
    setIsInitializing(false);

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [authenticator]);

  const contextValue = React.useMemo<OneContextType>(() => ({
    authenticator,
    model,
    isInitializing
  }), [authenticator, model, isInitializing]);

  return (
    <OneContext.Provider value={contextValue}>
      {children}
    </OneContext.Provider>
  );
}

export default OneProvider; 