import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';

export default function SettingsTab() {
  const router = useRouter();

  useEffect(() => {
    // Navigate to the settings screen while keeping tab bar
    router.push('/(screens)/settings.page');
  }, []);

  return null;
} 