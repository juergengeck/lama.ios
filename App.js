/**
 * Main App Component
 * 
 * This is a simple wrapper around the Expo Router App component.
 * It's used to ensure proper registration of the main component.
 */

import React from 'react';
import { App as ExpoRouterApp } from 'expo-router/build/qualified-entry';

export default function App() {
  return <ExpoRouterApp />;
} 