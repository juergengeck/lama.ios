/**
 * LLMSettings Component
 * 
 * UI component for managing language model settings:
 * - Provider configuration (Cloud, Anthropic, HuggingFace)
 * - Provider API keys (stored securely)
 * - Model parameters (temperature, tokens, etc)
 * - Provider capabilities and status
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, ScrollView } from 'react-native';
import { Text, Surface, ActivityIndicator, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app/useInstance';
import { LLMProviderSettings } from './LLMProviderSettings';
import type { LLMProviderModel } from '@src/models/ai/LLMProviderModel';
import { LLMSettingsModel } from '@src/models/ai/LLMSettingsModel';
import type { 
  LLMProviderConfig, 
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  OpenAIProviderConfig,
  CloudProviderConfig,
  LocalProviderConfig
} from '@src/recipes/llm-types';
import { useSettings } from '@src/providers/app/SettingsProvider';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { instance } = useInstance();
  const { providerConfigs, updateProvider, isLoading: isSettingsLoading } = useSettings();
  const [providers, setProviders] = useState<Map<string, LLMProviderModel>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let mounted = true;

    // Wait for instance to be ready
    if (!instance?.settingsManager) {
      console.log('[LLMSettings] Waiting for settings manager...');
      return;
    }

    const llmSettings = new LLMSettingsModel(instance.settingsManager);

    const initialize = async () => {
      try {
        await llmSettings.initialize();
        if (mounted) {
          setProviders(llmSettings.getProviders());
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

    // Subscribe to provider updates
    const unsubscribe = llmSettings.onProviderUpdated.listen((providerId) => {
      if (mounted) {
        setProviders(new Map(llmSettings.getProviders()));
      }
    });

    initialize();

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [instance?.settingsManager, t]);

  if (isLoading || isSettingsLoading) {
    return (
      <Surface style={styles.centerContainer} elevation={0}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={[styles.loadingText, { color: theme.colors.onSurface }]}>
          {t('status.initializing')}
        </Text>
      </Surface>
    );
  }

  if (error) {
    return (
      <Surface style={styles.centerContainer} elevation={0}>
        <Text style={[styles.errorText, { color: theme.colors.error }]}>
          {error}
        </Text>
      </Surface>
    );
  }

  const renderProvider = (provider: LLMProviderModel) => {
    const type = provider.getType() as LLMProviderConfig['type'];
    const config = providerConfigs[type];
    if (!config) return null;

    // Create a properly typed provider config based on the provider type
    const baseConfig = {
      $type$: 'LLMProviderConfig' as const,
      $version$: 1,
      name: provider.getName(),
      enabled: config.enabled,
      modelName: provider.getModelName(),
      capabilities: provider.getCapabilities(),
      lastUpdated: Date.now(),
      temperature: config.settings.temperature ?? 0.7,
      maxTokens: config.settings.maxTokens ?? 4096
    };

    // Type assertion to ensure settings match the provider type
    const settings = config.settings as any;

    let providerConfig;
    switch (type) {
      case 'anthropic':
        providerConfig = {
          ...baseConfig,
          type,
          settings
        } as AnthropicProviderConfig;
        break;
      case 'huggingface':
        providerConfig = {
          ...baseConfig,
          type,
          settings
        } as HuggingFaceProviderConfig;
        break;
      case 'openai':
        providerConfig = {
          ...baseConfig,
          type,
          settings
        } as OpenAIProviderConfig;
        break;
      case 'cloud':
        providerConfig = {
          ...baseConfig,
          type,
          settings
        } as CloudProviderConfig;
        break;
      case 'local':
        providerConfig = {
          ...baseConfig,
          type,
          settings
        } as LocalProviderConfig;
        break;
      default:
        return null;
    }

    return (
      <LLMProviderSettings
        key={provider.getName()}
        providerId={type}
        config={providerConfig}
        error={provider.getState().error?.message}
        isInitializing={provider.getState().status === 'initializing'}
      />
    );
  };

  return (
    <ScrollView style={styles.container}>
      <Surface style={styles.content} elevation={0}>
        <Text style={[styles.title, { color: theme.colors.onSurface }]}>
          {t('title')}
        </Text>
        <Text style={[styles.description, { color: theme.colors.onSurfaceVariant }]}>
          {t('description')}
        </Text>

        <Text style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
          {t('providers.title')}
        </Text>
        
        {Array.from(providers.values()).map(renderProvider)}
      </Surface>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  description: {
    fontSize: 16,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 16,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  errorText: {
    fontSize: 16,
    textAlign: 'center',
  }
}); 
