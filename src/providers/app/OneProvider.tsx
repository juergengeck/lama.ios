/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import type Model from '@src/digionko/model/Model';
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
  const [modelState, setModelState] = React.useState<Model | undefined>(undefined);
  const [isInitializing, setIsInitializing] = React.useState(true);
  
  // Initialize model state
  React.useEffect(() => {
    console.log('[OneProvider] Initial model state check');
    console.log('[OneProvider] Current auth state:', authenticator?.authState?.currentState);
    
    const model = getModel();
    console.log('[OneProvider] Initial model:', model ? 'present' : 'undefined');
    
    setModelState(model);
    setIsInitializing(false);
  }, []);

  // Subscribe to auth state changes to update model state
  React.useEffect(() => {
    console.log('[OneProvider] Setting up auth state listener');
    console.log('[OneProvider] Initial auth state:', authenticator?.authState?.currentState);
    
    let isMounted = true;
    
    const unsubscribe = authenticator.authState.onStateChange((fromState, toState) => {
      console.log(`[OneProvider] Auth state changed: ${fromState} -> ${toState}`);
      
      // Set initializing state while we wait for model changes
      setIsInitializing(true);
      
      if (isMounted) {
        const model = getModel();
        console.log('[OneProvider] Updating model after auth change:', model ? 'present' : 'undefined');
        setModelState(model);
        setIsInitializing(false);
      }
    });

    return () => {
      console.log('[OneProvider] Cleaning up auth state listener');
      isMounted = false;
      unsubscribe();
    };
  }, [authenticator]);

  const contextValue = React.useMemo(() => ({
    authenticator,
    model: modelState,
    isInitializing
  }), [authenticator, modelState, isInitializing]);

  return (
    <OneContext.Provider value={contextValue}>
      {children}
    </OneContext.Provider>
  );
}

export default OneProvider; 