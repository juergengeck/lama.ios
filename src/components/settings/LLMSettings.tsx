/**
 * LLMSettings Component
 * 
 * UI component for managing language model settings:
 * - Provider configuration (Cloud, Anthropic, HuggingFace)
 * - Provider API keys (stored securely)
 * - Model parameters (temperature, tokens, etc)
 * - Provider capabilities and status
 * 
 * The component handles:
 * 1. Loading and initializing provider configurations
 * 2. Managing provider states (enabled/disabled)
 * 3. Updating provider settings
 * 4. Synchronizing settings between the UI, settings provider, and LLM manager
 */

import React, { useEffect, useState, useCallback } from 'react';
import { StyleSheet, ScrollView } from 'react-native';
import { Text, Surface, ActivityIndicator, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app/useInstance';
import { LLMProviderSettings } from './LLMProviderSettings';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm-types';
import { LLMSettingsModel } from '@src/models/ai/LLMSettingsModel';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { ProviderRegistry } from '@src/models/ai/providers/config';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { instance } = useInstance();
  const { providerConfigs, updateProvider, isLoading: isSettingsLoading } = useSettings();
  
  // Local state for managing providers and loading/error states
  const [providers, setProviders] = useState<Map<string, LLMSettings>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let mounted = true;

    if (!instance?.settingsManager) {
      console.log('[LLMSettings] Waiting for settings manager...');
      return;
    }

    const llmManager = instance.getModelManager();
    
    const initialize = async () => {
      try {
        // Wait for LLM manager initialization
        if (!llmManager.isInitialized()) {
          await llmManager.waitForInitialization();
        }

        // Create settings model and get provider settings
        const llmSettings = new LLMSettingsModel(instance.settingsManager);
        const settings = await llmSettings.getProviderSettings();

        if (mounted) {
          setProviders(new Map(settings.map(s => [s.type, s])));
          setIsLoading(false);
        }
      } catch (err) {
        console.error('[LLMSettings] Failed to initialize:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : t('errors.initialization'));
          setIsLoading(false);
        }
      }
    };

    initialize();
    return () => { mounted = false; };
  }, [instance, t]);

  const handleProviderUpdate = useCallback(async (providerId: LLMSettings['type'], update: EnableProviderUpdate | UpdateProviderSettingsCommand) => {
    try {
      if (!instance?.settingsManager) return;
      
      const llmSettings = new LLMSettingsModel(instance.settingsManager);
      
      // Convert update to the format expected by updateProvider
      const settings = 'enabled' in update ? 
        { enabled: update.enabled } : 
        update.settings;
      
      await llmSettings.updateProvider(providerId, settings);
      
      // Refresh settings
      const newSettings = await llmSettings.getProviderSettings();
      setProviders(new Map(newSettings.map(s => [s.type, s])));
      setError(undefined);
    } catch (err) {
      console.error('[LLMSettings] Failed to update provider:', err);
      setError(err instanceof Error ? err.message : t('errors.update'));
    }
  }, [instance, t]);

  const renderProvider = (provider: LLMSettings) => {
    return (
      <LLMProviderSettings
        key={provider.type}
        providerId={provider.type}
        settings={provider}
        onUpdate={(update) => handleProviderUpdate(provider.type, update)}
      />
    );
  };

  if (isLoading) {
    return (
      <Surface style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" />
      </Surface>
    );
  }

  if (error) {
    return (
      <Surface style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text style={styles.error}>{error}</Text>
      </Surface>
    );
  }

  return (
    <ScrollView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.content}
    >
      {Array.from(providers.values()).map(renderProvider)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  error: {
    padding: 16,
    color: 'red',
  },
}); 
