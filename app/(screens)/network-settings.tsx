import React from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import NetworkSettingsScreen from '@src/screens/NetworkSettingsScreen';

/**
 * Network Settings Route
 * 
 * Wraps the NetworkSettingsScreen component with a header
 */
export default function NetworkSettingsRoute() {
  const { t } = useTranslation();
  
  return (
    <>
      <Stack.Screen
        options={{
          title: 'Network Settings',
          headerBackTitle: 'Back',
        }}
      />
      <NetworkSettingsScreen />
    </>
  );
} 