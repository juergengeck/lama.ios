/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { Model } from '@src/models/Model';
import { getModel } from '@src/initialization';

interface OneContextType {
  authenticator: MultiUser;
  model: Model | undefined;
  isInitializing: boolean;
}

const OneContext = React.createContext<OneContextType | null>(null);

export const useOne = () => {
  const context = React.useContext(OneContext);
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
  const [model, setModel] = React.useState<Model | undefined>(undefined);
  const [isInitializing, setIsInitializing] = React.useState(true);

  // Update model state when auth state changes
  React.useEffect(() => {
    console.log('[OneProvider] Setting up auth state handler');
    const unsubscribe = authenticator.authState.onStateChange((fromState, toState) => {
      console.log(`[OneProvider] Auth state changed: ${fromState} -> ${toState}`);
      
      if (toState === 'logged_in') {
        setIsInitializing(true);
        const currentModel = getModel();
        console.log('[OneProvider] Got model after login:', currentModel ? 'exists' : 'null');
        setModel(currentModel);
        setIsInitializing(false);
      } else if (toState === 'logged_out' || toState === 'logging_out') {
        console.log('[OneProvider] Clearing model due to logout');
        setModel(undefined);
        setIsInitializing(false);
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

    return unsubscribe;
  }, [authenticator]);

  const contextValue = React.useMemo(() => ({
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