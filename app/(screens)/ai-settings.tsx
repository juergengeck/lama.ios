/**
 * AI Settings Screen
 * 
 * Provides interface for configuring AI providers and settings.
 */

import React from 'react';
import { ScrollView } from 'react-native';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { AISettings } from '@src/components/settings/AISettings';
import { useTheme } from '@src/providers/app/AppTheme';

export default function AISettingsScreen() {
  const { styles } = useTheme();
  const { 
    providerConfigs,
    summaryConfig,
    updateProvider,
    updateSummary,
    importSettings
  } = useSettings();

  return (
    <ScrollView style={styles.screenContainer}>
      <AISettings
        providerConfigs={providerConfigs}
        summaryConfig={summaryConfig}
        onUpdateProvider={updateProvider}
        onUpdateSummary={updateSummary}
        onImportSettings={importSettings}
      />
    </ScrollView>
  );
} 