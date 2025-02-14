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
import type { LLMProviderModel } from '@src/models/ai/LLMProviderModel';
import { LLMSettingsModel } from '@src/models/ai/LLMSettingsModel';
import type { 
  LLMProviderConfig, 
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  OpenAIProviderConfig,
  CloudProviderConfig,
  LocalProviderConfig,
  AnthropicSettings,
  OpenAISettings,
  HuggingFaceSettings,
  CloudLLMSettings,
  LocalLLMSettings
} from '@src/recipes/llm-types';
import { useSettings } from '@src/providers/app/SettingsProvider';

export function LLMSettings() {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { instance } = useInstance();
  // Get settings context which provides access to provider configs and update functions
  const { providerConfigs, updateProvider, isLoading: isSettingsLoading } = useSettings();
  
  // Local state for managing providers and loading/error states
  const [providers, setProviders] = useState<Map<string, LLMProviderModel>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();

  /**
   * Effect hook for initializing providers and setting up subscriptions
   * 
   * This effect:
   * 1. Waits for the settings manager to be ready
   * 2. Initializes the LLM manager if needed
   * 3. Sets up provider models
   * 4. Subscribes to provider state changes
   */
  useEffect(() => {
    let mounted = true;

    // Wait for instance to be ready
    if (!instance?.settingsManager) {
      console.log('[LLMSettings] Waiting for settings manager...');
      return;
    }

    const llmManager = instance.getModelManager();
    
    /**
     * Initializes provider settings and models
     * Called when the LLM manager is ready or when provider state changes
     */
    const initialize = async () => {
      try {
        // Wait for LLM manager initialization
        if (!llmManager.isInitialized()) {
          await llmManager.waitForInitialization();
        }

        // Create and initialize settings model
        const llmSettings = new LLMSettingsModel(instance.settingsManager);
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

    // Subscribe to provider state changes
    const unsubscribe = llmManager.onStateChange.listen((state) => {
      if (mounted && state === 'ready') {
        initialize();
      }
    });

    // Start initialization if not already initialized
    if (!llmManager.isInitialized()) {
      setIsLoading(true);
      llmManager.initializeStoredProviders().catch((err) => {
        console.error('[LLMSettings] Failed to initialize LLM manager:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : t('errors.initialization'));
          setIsLoading(false);
        }
      });
    } else {
      initialize();
    }

    // Cleanup subscription on unmount
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [instance?.settingsManager, t]);

  /**
   * Handles updates to provider configuration
   * 
   * This function coordinates updates between:
   * 1. The settings provider (for persistent storage)
   * 2. The LLM manager (for runtime state)
   * 
   * It handles both settings updates and enable/disable operations
   * by calling the appropriate methods in sequence.
   * 
   * @param providerId - ID of the provider to update
   * @param config - New provider configuration
   */
  const handleProviderUpdate = useCallback(async (providerId: string, config: LLMProviderConfig) => {
    try {
      if (!instance?.settingsManager) return;
      
      // Get LLM manager first to check initialization
      const llmManager = instance.getModelManager();
      if (!llmManager.isInitialized()) {
        throw new Error('LLM manager not initialized');
      }

      // If we're enabling/disabling, do that first
      if (config.enabled !== undefined && config.enabled !== providerConfigs[providerId]?.enabled) {
        console.log(`[LLMSettings] ${config.enabled ? 'Enabling' : 'Disabling'} ${providerId}`);
        await llmManager.enableProvider(providerId, config.enabled);
      }

      // Then update settings if they've changed
      if (config.settings) {
        console.log(`[LLMSettings] Storing settings for ${providerId}:`, config.settings);
        await llmManager.updateProviderSettings(providerId, config.settings);
      }

      // Finally update through settings provider for persistence
      await updateProvider(providerId, config);
    } catch (err) {
      console.error(`[LLMSettings] Failed to ${config.enabled ? 'enable' : 'update'} ${providerId}:`, err);
      setError(err instanceof Error ? err.message : t('errors.update_failed'));
      throw err; // Re-throw to let the component handle the error
    }
  }, [updateProvider, instance, providerConfigs, t]);

  // Show loading state while initializing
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

  // Show error state if initialization failed
  if (error) {
    return (
      <Surface style={styles.centerContainer} elevation={0}>
        <Text style={[styles.errorText, { color: theme.colors.error }]}>
          {error}
        </Text>
      </Surface>
    );
  }

  /**
   * Renders a provider settings component based on provider type
   * 
   * This function:
   * 1. Determines the provider type
   * 2. Creates a properly typed configuration object
   * 3. Renders the appropriate settings UI
   * 
   * @param provider - Provider model to render settings for
   * @returns Provider settings component or null if type is unknown
   */
  const renderProvider = (provider: LLMProviderModel) => {
    const type = provider.getType() as LLMProviderConfig['type'];
    const config = providerConfigs[type];

    // Create base configuration common to all providers
    const baseConfig = {
      $type$: 'LLMProviderConfig' as const,
      $version$: 1,
      name: provider.getName(),
      enabled: config?.enabled ?? false,
      modelName: provider.getModelName(),
      capabilities: provider.getCapabilities(),
      lastUpdated: Date.now(),
      temperature: config?.settings?.temperature ?? 0.7,
      maxTokens: config?.settings?.maxTokens ?? 4096
    };

    // Create provider-specific configuration and render appropriate settings UI
    switch (type) {
      case 'anthropic': {
        const settings: AnthropicSettings = {
          apiKey: (config?.settings as AnthropicSettings)?.apiKey || '',
          model: (config?.settings as AnthropicSettings)?.model || 'claude-3-sonnet',
          temperature: config?.settings?.temperature ?? 0.7,
          maxTokens: config?.settings?.maxTokens ?? 4096,
          email: (config?.settings as AnthropicSettings)?.email || ''
        };
        return (
          <LLMProviderSettings
            key={provider.getName()}
            providerId={type}
            config={{
              ...baseConfig,
              type,
              settings
            } as AnthropicProviderConfig}
            error={provider.getState().error?.message}
            isInitializing={provider.getState().status === 'initializing'}
            onProviderUpdate={handleProviderUpdate}
          />
        );
      }
      case 'huggingface': {
        const settings: HuggingFaceSettings = {
          apiKey: (config?.settings as HuggingFaceSettings)?.apiKey || '',
          endpoint: (config?.settings as HuggingFaceSettings)?.endpoint || 'https://api-inference.huggingface.co/models/',
          model: (config?.settings as HuggingFaceSettings)?.model || provider.getModelName(),
          temperature: config?.settings?.temperature ?? 0.7,
          maxTokens: config?.settings?.maxTokens ?? 4096
        };
        return (
          <LLMProviderSettings
            key={provider.getName()}
            providerId={type}
            config={{
              ...baseConfig,
              type,
              settings
            } as HuggingFaceProviderConfig}
            error={provider.getState().error?.message}
            isInitializing={provider.getState().status === 'initializing'}
            onProviderUpdate={handleProviderUpdate}
          />
        );
      }
      case 'openai': {
        const settings: OpenAISettings = {
          apiKey: (config?.settings as OpenAISettings)?.apiKey || '',
          model: (config?.settings as OpenAISettings)?.model || 'gpt-4',
          temperature: config?.settings?.temperature ?? 0.7,
          maxTokens: config?.settings?.maxTokens ?? 4096
        };
        return (
          <LLMProviderSettings
            key={provider.getName()}
            providerId={type}
            config={{
              ...baseConfig,
              type,
              settings
            } as OpenAIProviderConfig}
            error={provider.getState().error?.message}
            isInitializing={provider.getState().status === 'initializing'}
            onProviderUpdate={handleProviderUpdate}
          />
        );
      }
      case 'cloud': {
        const settings: CloudLLMSettings = {
          apiKey: (config?.settings as CloudLLMSettings)?.apiKey || '',
          endpoint: (config?.settings as CloudLLMSettings)?.endpoint || '',
          model: (config?.settings as CloudLLMSettings)?.model || provider.getModelName(),
          temperature: config?.settings?.temperature ?? 0.7,
          maxTokens: config?.settings?.maxTokens ?? 4096
        };
        return (
          <LLMProviderSettings
            key={provider.getName()}
            providerId={type}
            config={{
              ...baseConfig,
              type,
              settings
            } as CloudProviderConfig}
            error={provider.getState().error?.message}
            isInitializing={provider.getState().status === 'initializing'}
            onProviderUpdate={handleProviderUpdate}
          />
        );
      }
      case 'local': {
        const settings: LocalLLMSettings = {
          modelPath: (config?.settings as LocalLLMSettings)?.modelPath || '',
          modelName: (config?.settings as LocalLLMSettings)?.modelName || provider.getModelName(),
          temperature: config?.settings?.temperature ?? 0.7,
          maxTokens: config?.settings?.maxTokens ?? 4096,
          threads: (config?.settings as LocalLLMSettings)?.threads ?? 4,
          batchSize: (config?.settings as LocalLLMSettings)?.batchSize ?? 512
        };
        return (
          <LLMProviderSettings
            key={provider.getName()}
            providerId={type}
            config={{
              ...baseConfig,
              type,
              settings
            } as LocalProviderConfig}
            error={provider.getState().error?.message}
            isInitializing={provider.getState().status === 'initializing'}
            onProviderUpdate={handleProviderUpdate}
          />
        );
      }
      default:
        return null;
    }
  };

  // Render the main settings UI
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
        
        {/* Render settings for each provider */}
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
