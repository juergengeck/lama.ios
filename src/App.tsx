import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import useCachedResources from './hooks/useCachedResources';
import useColorScheme from './hooks/useColorScheme';
import Navigation from './navigation';
import { LogBox } from 'react-native';
import { getModel } from './initialization';
import DebugProvider from './components/DebugOverlay';
import DebugGesture from './utils/DebugGesture';
import { debugService } from './utils/DebugService';

// Ignore noisy system logs
LogBox.ignoreLogs([
  'EventEmitter.removeListener',
  '[SERIALIZE:CORE]',
  '[SERIALIZE:EXPO]',
  'Expo/Promise debug',
  'util/promise debug',
  '[lama] Expo/Promise debug',
  '[lama] util/promise debug',
  'Released reentrant lock',
  'Fully released lock',
  'Acquiring lock',
  'Using platform implementation for lock',
  'merge_version_nodes'
]);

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
          
          // Let the debug overlay know the app is initialized
          if (__DEV__) {
            debugService.info("[App] App fully initialized with model");
          }
        }
      }, 1000);
      
      // Clean up interval on unmount
      return () => clearInterval(interval);
    };
    
    checkModelAvailability();
  }, [appModel]);

  if (!isLoadingComplete) {
    return null;
  }

  // In production, render without debug wrappers
  if (!__DEV__) {
    return (
      <SafeAreaProvider>
        {appModel ? (
          <Navigation colorScheme={colorScheme} appModel={appModel} />
        ) : (
          <StatusBar />
        )}
        <StatusBar />
      </SafeAreaProvider>
    );
  }

  // In development, include debug wrappers
  return (
    <SafeAreaProvider>
      <DebugProvider>
        <DebugGesture>
          {appModel ? (
            <Navigation colorScheme={colorScheme} appModel={appModel} />
          ) : (
            <StatusBar />
          )}
          <StatusBar />
        </DebugGesture>
      </DebugProvider>
    </SafeAreaProvider>
  );
} 