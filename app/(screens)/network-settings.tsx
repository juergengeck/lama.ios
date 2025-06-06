import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import NetworkSettingsScreen from '@src/screens/NetworkSettingsScreen';

/**
 * Network Settings Route
 * 
 * Wraps the NetworkSettingsScreen component with a header
 * Supports optional `tab` parameter to set initial tab
 */
export default function NetworkSettingsRoute() {
  const { t } = useTranslation();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  
  // Validate tab parameter and provide default
  const validTabs = ['discovery', 'connection', 'advanced', 'diagnostics'] as const;
  const initialTab = validTabs.includes(tab as any) ? (tab as any) : 'connection';
  
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <NetworkSettingsScreen initialTab={initialTab} />
    </>
  );
} 