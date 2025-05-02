import React from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import NetworkSettingsScreen from '@src/screens/NetworkSettingsScreen';
import { ScreenLayout } from '@src/components/layout';

/**
 * Network Settings Route
 * 
 * Wraps the NetworkSettingsScreen component with consistent layout
 */
export default function NetworkSettingsRoute() {
  const { t } = useTranslation();
  
  return (
    <ScreenLayout>
      <NetworkSettingsScreen />
    </ScreenLayout>
  );
} 