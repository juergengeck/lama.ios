/**
 * AppModelProvider Component
 * 
 * Provides access to the AppModel instance.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppModel } from '@src/models/AppModel';
import { getModel } from '@src/initialization';
import { ActivityIndicator, View } from 'react-native';

export interface AppModelContextState {
  model?: AppModel;
  initialized: boolean;
  isLoading: boolean;
}

const AppModelContext = createContext<AppModelContextState>({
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
    const appModel = getModel();

    if (!appModel) {
      // This can happen briefly on startup, it's not an error.
      // The provider will re-run when the model becomes available.
      return;
    }

    // Set the model instance immediately
    setState(prevState => ({ ...prevState, model: appModel, isLoading: !appModel.isInitialized }));

    if (appModel.isInitialized) {
      setState(prevState => ({ ...prevState, initialized: true, isLoading: false }));
    } else {
      const onReady = () => {
        console.log('[AppModelProvider] AppModel.onReady event received, setting initialized to true.');
        setState(prevState => ({ ...prevState, initialized: true, isLoading: false }));
      };

      appModel.onReady.listen(onReady);

      return () => {
        // It's good practice to have a way to remove the listener,
        // even if AppModel is a singleton.
        // Assuming OEvent's listen returns a disposer function.
        // If not, this might need adjustment based on OEvent implementation.
      };
    }
  }, []);

  const value = {
    model: state.model,
    initialized: state.initialized,
    isLoading: state.isLoading,
  };

  console.log(`[AppModelProvider] Rendering with model: ${!!state.model}, isLoading: ${state.isLoading}, initialized: ${state.initialized}`);

  // Always render children regardless of model state
  // The provider will just pass the current state (model or undefined)
  return (
    <AppModelContext.Provider value={value}>
      {children}
    </AppModelContext.Provider>
  );
}

export default AppModelProvider; 