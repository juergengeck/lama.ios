import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import useCachedResources from './hooks/useCachedResources';
import useColorScheme from './hooks/useColorScheme';
import Navigation from './navigation';
import { LogBox } from 'react-native';
import { getModel } from './initialization';

LogBox.ignoreLogs(['EventEmitter.removeListener']);

// Do not create a new AppModel instance here - use the one from initialization
// The instance will be created and managed by the initialization module

export default function App() {
  const isLoadingComplete = useCachedResources();
  const colorScheme = useColorScheme();
  const [isInitialized, setIsInitialized] = useState(false);
  const [appModel, setAppModel] = useState(getModel());

  // Check for model availability after login
  useEffect(() => {
    console.log("[App] Setting up model availability check");
    
    const checkModelAvailability = async () => {
      // Check periodically if the model has been initialized elsewhere
      const interval = setInterval(() => {
        const model = getModel();
        if (model && !appModel) {
          console.log("[App] App model is now available");
          setAppModel(model);
          setIsInitialized(true);
          clearInterval(interval);
        }
      }, 1000);
      
      // Clean up interval on unmount
      return () => clearInterval(interval);
    };
    
    checkModelAvailability();
  }, [appModel]);

  if (!isLoadingComplete) {
    return null;
  } else {
    return (
      <SafeAreaProvider>
        {appModel ? (
          <Navigation colorScheme={colorScheme} appModel={appModel} />
        ) : (
          <StatusBar /> // Just show status bar while waiting for appModel
        )}
        <StatusBar />
      </SafeAreaProvider>
    );
  }
} 