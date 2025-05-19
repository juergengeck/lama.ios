/**
 * Main App Component
 * 
 * This is a simple wrapper around the Expo Router App component.
 * It's used to ensure proper registration of the main component.
 */

import React from 'react';
import { App as ExpoRouterApp } from 'expo-router/build/qualified-entry';
// Use absolute path import for react-native to avoid resolution issues
import { LogBox } from './node_modules/react-native';

// Suppress specific warning messages
LogBox.ignoreLogs([
  'Failed to get size for image',
  'Sending `onAnimatedValueUpdate`',
  '`new NativeEventEmitter()`', // Suppress NativeEventEmitter warnings
  'Require cycle',
  'ReactNativeFiberHostComponent',
  'Animating height of',
  'NativeAnimated'
]);

export default function App() {
  return <ExpoRouterApp />;
} 