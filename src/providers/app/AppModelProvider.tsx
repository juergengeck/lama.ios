/**
 * AppModelProvider Component
 * 
 * Provides access to the AppModel instance.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppModel } from '@src/models/AppModel';
import { getModel, onModelReady } from '@src/initialization';
import { ActivityIndicator, View } from 'react-native';

export interface AppModelContextState {
  model?: AppModel;
  initialized: boolean;
  isLoading: boolean;
}

const AppModelContext = createContext<AppModelContextState>({
  model: undefined,
  initialized: false,
  isLoading: true,
});

export const useInstance = () => {
  const context = useContext(AppModelContext);
  if (!context) {
    throw new Error('useInstance must be used within an AppModelProvider');
  }
  return context;
};

interface AppModelProviderProps {
  children: React.ReactNode;
}

/**
 * Provider component that makes AppModel available to child components
 */
export function AppModelProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<AppModelContextState>({
    model: undefined,
    initialized: false,
    isLoading: true,
  });

  useEffect(() => {
    const handleModelReady = () => {
      const model = getModel();
      if (model) {
        console.log('[AppModelProvider] Model is ready, updating state.');
        setState({
          model,
          initialized: true,
          isLoading: false,
        });
      }
    };

    // Listen for the model ready event
    const unsubscribe = onModelReady.on(handleModelReady);

    // Initial check in case the model is already ready when the provider mounts
    const initialModel = getModel();
    if (initialModel && initialModel.currentState === 'Initialised') {
      handleModelReady();
    }

    // Cleanup listener on unmount
    return () => {
      unsubscribe();
    };
  }, []);

  console.log(`[AppModelProvider] Rendering with model: ${!!state.model}, isLoading: ${state.isLoading}, initialized: ${state.initialized}`);

  return (
    <AppModelContext.Provider value={state}>
      {children}
    </AppModelContext.Provider>
  );
}

export default AppModelProvider; 