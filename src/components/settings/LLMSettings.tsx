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
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/types/llm';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { ProviderRegistry } from '@src/providers/llm/config';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { providerConfigs, updateProvider, isLoading, error } = useSettings();
  const registry = ProviderRegistry.getInstance();

  // Handle provider updates through the global settings provider
  const handleProviderUpdate = useCallback(async (providerId: LLMSettings['type'], update: EnableProviderUpdate | UpdateProviderSettingsCommand) => {
    try {
      // Get existing config or create new one from registry defaults
      const existingConfig = providerConfigs[providerId] || registry.getDefaultConfig(providerId);
      
      // Convert update to the format expected by updateProvider
      const config = 'enabled' in update ? 
        { ...existingConfig, enabled: update.enabled } : 
        { ...existingConfig, ...update.settings };
      
      await updateProvider(providerId, config);
    } catch (err) {
      console.error('[LLMSettings] Failed to update provider:', err);
    }
  }, [providerConfigs, updateProvider]);

  // Memoize provider rendering
  const renderProvider = useCallback((type: LLMSettings['type']) => {
    // Get existing config or default from registry
    const settings = providerConfigs[type] || registry.getDefaultConfig(type);
    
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
