/**
 * AppModelProvider Component
 * 
 * Provides access to the AppModel instance.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppModel } from '@src/models/AppModel';
import { getModel } from '@src/initialization';
import { ActivityIndicator, View } from 'react-native';

// Create a context for AppModel
const AppModelContext = createContext<{
  model?: AppModel;
  isLoading: boolean;
  initialized: boolean;
}>({
  model: undefined,
  isLoading: true,
  initialized: false,
});

// Hook to access AppModel
export const useAppModel = () => {
  return useContext(AppModelContext);
};

interface AppModelProviderProps {
  children: React.ReactNode;
}

/**
 * Provider component that makes AppModel available to child components
 */
export const AppModelProvider: React.FC<AppModelProviderProps> = ({ children }) => {
  const [model, setModel] = useState<AppModel | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    // On mount, try to get the model
    let isMounted = true;

    const initModel = async () => {
      try {
        // Check if model exists (from initialization)
        const appModel = getModel();
        
        console.log(`[AppModelProvider] Model exists: ${!!appModel}`);
        
        if (isMounted) {
          if (appModel) {
            console.log(`[AppModelProvider] Setting model with state: ${appModel.state?.currentState}`);
            console.log(`[AppModelProvider] AIAssistantModel available: ${!!appModel.aiAssistantModel}`);
            if (appModel.aiAssistantModel) {
              console.log(`[AppModelProvider] AIAssistantModel ready: ${appModel.aiAssistantModel.isReady ? appModel.aiAssistantModel.isReady() : 'method not available'}`);
            }
            
            setModel(appModel);
            setInitialized(true);
          }
          // Always set loading to false, even if no model exists
          console.log(`[AppModelProvider] Setting isLoading to false`);
          setIsLoading(false);
        }
      } catch (error) {
        console.error('[AppModelProvider] Error getting model:', error);
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    initModel();

    // Set up cleanup
    return () => {
      isMounted = false;
    };
  }, []);

  // Set up model change check on interval
  useEffect(() => {
    // Check for model changes every 2 seconds
    const intervalId = setInterval(() => {
      const currentModel = getModel();
      
      // Only update if changed (comparing references)
      if (currentModel && currentModel !== model) {
        console.log('[AppModelProvider] Model changed, updating context');
        setModel(currentModel);
        setInitialized(true);
      }
    }, 2000);

    return () => clearInterval(intervalId);
  }, [model]);

  const value = {
    model,
    isLoading,
    initialized,
  };

  console.log(`[AppModelProvider] Rendering with model: ${!!model}, isLoading: ${isLoading}, initialized: ${initialized}`);

  // Always render children regardless of model state
  // The provider will just pass the current state (model or undefined)
  return (
    <AppModelContext.Provider value={value}>
      {children}
    </AppModelContext.Provider>
  );
};

export default AppModelProvider; 