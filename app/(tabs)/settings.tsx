import React from 'react';
import { useRouter } from 'expo-router';
import SettingsScreen from '../(screens)/settings.page';

export default function SettingsTab() {
  const router = useRouter();
  return <SettingsScreen />;
} 