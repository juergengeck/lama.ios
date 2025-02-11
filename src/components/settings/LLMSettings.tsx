/**
 * LLMSettings Component
 * 
 * UI component for managing language model settings:
 * - Lists installed models
 * - Shows model details (size, parameters, etc)
 * - Allows deleting models
 * - Shows model usage stats
 */

import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, List } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { LLMProviderSettings } from './LLMProviderSettings';
import type { 
  LLMProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand
} from '@src/recipes/LLMRecipes';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const { providerConfigs, updateProvider, error: settingsError } = useSettings();

  return (
    <ScrollView style={styles.container}>
      <List.Section>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          {t('providers.title')}
        </Text>

        {/* Cloud Provider */}
        <LLMProviderSettings<'cloud'>
          providerId="cloud"
          config={providerConfigs.cloud}
          onUpdate={{
            enable: (update) => updateProvider.enable('cloud', update),
            updateSettings: (update) => updateProvider.updateSettings('cloud', update)
          }}
          error={settingsError || undefined}
        />

        {/* Anthropic Provider */}
        <LLMProviderSettings<'anthropic'>
          providerId="anthropic"
          config={providerConfigs.anthropic}
          onUpdate={{
            enable: (update) => updateProvider.enable('anthropic', update),
            updateSettings: (update) => updateProvider.updateSettings('anthropic', update)
          }}
          error={settingsError || undefined}
        />

        {/* Hugging Face Provider */}
        <LLMProviderSettings<'huggingface'>
          providerId="huggingface"
          config={providerConfigs.huggingface}
          onUpdate={{
            enable: (update) => updateProvider.enable('huggingface', update),
            updateSettings: (update) => updateProvider.updateSettings('huggingface', update)
          }}
          error={settingsError || undefined}
        />
      </List.Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    textTransform: 'uppercase',
  }
}); 
