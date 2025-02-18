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

import React, { useCallback } from 'react';
import { StyleSheet, ScrollView } from 'react-native';
import { Text, Surface, ActivityIndicator, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { LLMProviderSettings } from './LLMProviderSettings';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { ProviderRegistry } from '@src/models/llm/providers/config';
import { useInstance } from '@src/providers/app';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { instance } = useInstance();
  const { providerConfigs, isLoading, error } = useSettings();
  const registry = ProviderRegistry.getInstance();

  // Handle provider updates through the LLM manager
  const handleProviderUpdate = useCallback(async (
    providerId: LLMSettings['type'], 
    update: EnableProviderUpdate | UpdateProviderSettingsCommand
  ) => {
    if (!instance) return;
    
    try {
      const llmManager = await instance.getModelManager();
      
      // Convert both types of updates to settings updates
      const settings = 'enabled' in update ? 
        { enabled: update.enabled } : 
        update.settings;
      
      await llmManager.updateProviderSettings(providerId, settings);
    } catch (err) {
      console.error('[LLMSettings] Failed to update provider:', err);
    }
  }, [instance]);

  // Memoize provider rendering
  const renderProvider = useCallback((type: LLMSettings['type']) => {
    const defaultConfig = registry.getDefaultConfig(type);
    const currentConfig = providerConfigs[type];
    
    // Use default config as base, override with current settings if they exist
    const settings = currentConfig ? {
      ...defaultConfig,
      ...currentConfig
    } : defaultConfig;
    
    return (
      <LLMProviderSettings
        key={type}
        providerId={type}
        settings={settings}
        onUpdate={(update) => handleProviderUpdate(type, update)}
      />
    );
  }, [handleProviderUpdate, providerConfigs]);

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
      {registry.getProviderOrder().map(renderProvider)}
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
