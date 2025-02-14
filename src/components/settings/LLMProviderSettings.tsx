import React, { useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, Switch, Platform } from 'react-native';
import { TextInput, HelperText, ActivityIndicator, Surface, useTheme, Text, List, Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useOne } from '@src/providers/app/OneProvider';
import type { 
  LLMProviderConfig, 
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  OpenAIProviderConfig,
  CloudProviderConfig,
  LocalProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand,
  AnthropicSettings,
  CloudLLMSettings,
  HuggingFaceSettings,
  LocalLLMSettings,
  OpenAISettings
} from '@src/recipes/llm-types';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { LLMManager } from '@src/models/ai/LLMManager';
import { ProviderRegistry } from '@src/models/ai/providers/config';

interface AppModel {
  owner?: {
    email?: string;
    personId?: string;
  };
  leuteModel?: LeuteModel;
  topicModel?: TopicModel;
  getModelManager: () => LLMManager;
}

interface ProviderState {
  error?: string;
  isInitializing?: boolean;
  isUpdating?: boolean;
  providerConfigs?: Record<string, LLMProviderConfig>;
}

interface LLMProviderSettingsProps<T extends LLMProviderConfig['type']> {
  providerId: T;
  config: T extends 'anthropic' ? AnthropicProviderConfig :
          T extends 'huggingface' ? HuggingFaceProviderConfig :
          T extends 'openai' ? OpenAIProviderConfig :
          T extends 'cloud' ? CloudProviderConfig :
          T extends 'local' ? LocalProviderConfig :
          never;
  error?: string;
  isInitializing?: boolean;
  onProviderUpdate: (providerId: string, config: LLMProviderConfig) => Promise<void>;
}

/**
 * LLMProviderSettings Component
 * 
 * UI component for managing provider-specific LLM settings:
 * - Provider configuration (API keys, endpoints, models)
 * - Provider state (enabled/disabled)
 * - Model parameters (temperature, tokens)
 * - Provider capabilities
 * 
 * The component handles:
 * 1. Local state management for settings updates
 * 2. Validation of provider-specific settings
 * 3. Secure storage of API keys
 * 4. Real-time UI feedback during updates
 * 
 * Settings are only saved when:
 * - User finishes typing (onBlur)
 * - User explicitly saves (model selection)
 * - Provider is enabled/disabled
 */

// Type guards for settings
const isAnthropicSettings = (settings: any): settings is AnthropicSettings => {
  return settings && 'apiKey' in settings && 'model' in settings;
};

const isHuggingFaceSettings = (settings: any): settings is HuggingFaceSettings => {
  return settings && 'apiKey' in settings && 'endpoint' in settings;
};

const isOpenAISettings = (settings: any): settings is OpenAISettings => {
  return settings && 'apiKey' in settings && 'model' in settings;
};

const isCloudSettings = (settings: any): settings is CloudLLMSettings => {
  return settings && 'apiKey' in settings && 'endpoint' in settings;
};

const isLocalSettings = (settings: any): settings is LocalLLMSettings => {
  return settings && 'modelPath' in settings && 'modelName' in settings;
};

/**
 * Helper function to create a consistent configuration object
 * Ensures all required fields are present and properly typed
 * 
 * @param currentConfig - Current provider configuration
 * @param enabled - Whether the provider is enabled
 * @param settings - Partial updates to apply
 * @returns Complete provider configuration
 */
const createUpdatedConfig = (
  currentConfig: LLMProviderConfig,
  enabled: boolean,
  settings: LLMProviderConfig['settings']
): LLMProviderConfig => ({
  ...currentConfig,
  enabled,
  settings,
  $type$: 'LLMProviderConfig',
  $version$: 1,
  lastUpdated: Date.now()
});

/**
 * Provider settings component
 * Renders provider-specific configuration UI based on provider type
 * 
 * @param providerId - ID of the provider to configure
 * @param config - Initial provider configuration
 * @param error - Error message to display
 * @param isInitializing - Whether the provider is initializing
 * @param onProviderUpdate - Callback for configuration updates
 */
export function LLMProviderSettings<T extends LLMProviderConfig['type']>({ 
  providerId, 
  config: initialConfig, 
  error: propError,
  isInitializing = false,
  onProviderUpdate
}: LLMProviderSettingsProps<T>) {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { instance } = useOne() as { instance?: AppModel };
  const error = propError;
  const [isUpdating, setIsUpdating] = useState(false);
  const [localSettings, setLocalSettings] = useState(initialConfig.settings);

  useEffect(() => {
    setLocalSettings(initialConfig.settings);
  }, [initialConfig.settings]);

  const handleEnableChange = useCallback(async (enabled: boolean) => {
    if (!instance?.getModelManager) return;
    try {
      setIsUpdating(true);
      const updatedConfig = createUpdatedConfig(initialConfig, enabled, localSettings);
      await onProviderUpdate(providerId, updatedConfig);
    } catch (err) {
      console.error(`Failed to ${enabled ? 'enable' : 'disable'} ${providerId}:`, err);
    } finally {
      setIsUpdating(false);
    }
  }, [providerId, instance, initialConfig, localSettings, onProviderUpdate]);

  const handleTextInputChange = useCallback((key: string, value: string | number) => {
    setLocalSettings(prev => ({
      ...prev,
      [key]: value
    }));
  }, []);

  const handleInputBlur = useCallback(async () => {
    try {
      setIsUpdating(true);
      const updatedConfig = createUpdatedConfig(initialConfig, initialConfig.enabled, localSettings);
      await onProviderUpdate(providerId, updatedConfig);
    } catch (err) {
      console.error('Failed to save settings:', err);
    } finally {
      setIsUpdating(false);
    }
  }, [providerId, initialConfig, localSettings, onProviderUpdate]);

  const handleModelChange = useCallback(async (model: string) => {
    try {
      setIsUpdating(true);
      const newSettings = {
        ...localSettings,
        model
      };
      setLocalSettings(newSettings);
      const updatedConfig = createUpdatedConfig(initialConfig, initialConfig.enabled, newSettings);
      await onProviderUpdate(providerId, updatedConfig);
    } catch (err) {
      console.error('Failed to update model:', err);
    } finally {
      setIsUpdating(false);
    }
  }, [providerId, initialConfig, localSettings, onProviderUpdate]);

  /**
   * Renders settings UI for Anthropic provider
   * Includes API key, email, and model selection
   */
  const renderAnthropicSettings = (settings: AnthropicProviderConfig['settings']) => {
    // Assert type for this specific render function
    const currentSettings = localSettings as AnthropicSettings;
    
    const models = [
      { label: 'Claude 3 Opus', value: 'claude-3-opus' },
      { label: 'Claude 3 Sonnet', value: 'claude-3-sonnet' },
      { label: 'Claude 3 Haiku', value: 'claude-3-haiku' }
    ];
    
    const selectedModel = models.find(m => m.value === currentSettings.model) || models[1];

    return (
      <View style={styles.section}>
        <TextInput
          mode="outlined"
          label={t('providers.anthropic.apiKey')}
          value={currentSettings.apiKey || ''}
          onChangeText={(value) => handleTextInputChange('apiKey', value)}
          onBlur={handleInputBlur}
          secureTextEntry
          placeholder={t('providers.anthropic.apiKeyPlaceholder')}
          style={styles.input}
          disabled={isUpdating}
        />
        <TextInput
          mode="outlined"
          label={t('providers.anthropic.email')}
          value={currentSettings.email || ''}
          onChangeText={(value) => handleTextInputChange('email', value)}
          onBlur={handleInputBlur}
          placeholder={t('providers.anthropic.emailPlaceholder')}
          style={styles.input}
          disabled={isUpdating}
        />
        <List.Item
          title={t('providers.anthropic.model')}
          description={selectedModel.label}
          onPress={() => {
            const currentIndex = models.findIndex(m => m.value === currentSettings.model);
            const nextIndex = (currentIndex + 1) % models.length;
            handleModelChange(models[nextIndex].value);
          }}
          style={styles.listItem}
          disabled={isUpdating}
        />
      </View>
    );
  };

  /**
   * Renders settings UI for HuggingFace provider
   * Includes API key, endpoint, and model selection
   */
  const renderHuggingFaceSettings = (settings: HuggingFaceProviderConfig['settings']) => {
    const currentSettings = localSettings as HuggingFaceSettings;
    
    return (
      <View style={styles.section}>
        <TextInput
          mode="outlined"
          label={t('providers.huggingface.apiKey')}
          value={currentSettings.apiKey}
          onChangeText={(value) => handleTextInputChange('apiKey', value)}
          secureTextEntry
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.huggingface.endpoint')}
          value={currentSettings.endpoint}
          onChangeText={(value) => handleTextInputChange('endpoint', value)}
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.huggingface.model')}
          value={currentSettings.model ?? ''}
          onChangeText={(value) => handleModelChange(value)}
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Renders settings UI for OpenAI provider
   * Includes API key, model, and organization configuration
   */
  const renderOpenAISettings = (settings: OpenAIProviderConfig['settings']) => {
    const openAISettings = localSettings as OpenAISettings;
    return (
      <View style={styles.section}>
        <TextInput
          mode="outlined"
          label={t('providers.openai.apiKey')}
          value={openAISettings.apiKey}
          onChangeText={(value) => handleTextInputChange('apiKey', value)}
          secureTextEntry
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.openai.model')}
          value={openAISettings.model ?? ''}
          onChangeText={(value) => handleModelChange(value)}
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.openai.organization')}
          value={openAISettings.organization ?? ''}
          onChangeText={(value) => handleTextInputChange('organization', value)}
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Renders settings UI for cloud provider
   * Includes API key and endpoint configuration
   */
  const renderCloudSettings = (settings: CloudProviderConfig['settings']) => {
    const cloudSettings = localSettings as CloudLLMSettings;
    return (
      <View style={styles.section}>
        <TextInput
          mode="outlined"
          label={t('providers.cloud.apiKey')}
          value={cloudSettings.apiKey}
          onChangeText={(value) => handleTextInputChange('apiKey', value)}
          secureTextEntry
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.cloud.endpoint')}
          value={cloudSettings.endpoint}
          onChangeText={(value) => handleTextInputChange('endpoint', value)}
          error={!!error}
          disabled={isInitializing || isUpdating}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Renders settings UI for local provider
   * Includes model path, name, and performance settings
   */
  const renderLocalSettings = (settings: LocalProviderConfig['settings']) => {
    const localModelSettings = localSettings as LocalLLMSettings;
    return (
      <View style={styles.section}>
        <TextInput
          mode="outlined"
          label={t('providers.local.modelPath')}
          value={localModelSettings.modelPath}
          onChangeText={(value) => handleTextInputChange('modelPath', value)}
          error={!!error}
          disabled={isInitializing}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.local.modelName')}
          value={localModelSettings.modelName}
          onChangeText={(value) => handleTextInputChange('modelName', value)}
          error={!!error}
          disabled={isInitializing}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.local.threads')}
          value={String(localModelSettings.threads ?? 1)}
          onChangeText={(value) => handleTextInputChange('threads', parseInt(value, 10))}
          keyboardType="numeric"
          error={!!error}
          disabled={isInitializing}
          style={styles.input}
        />
        <TextInput
          mode="outlined"
          label={t('providers.local.batchSize')}
          value={String(localModelSettings.batchSize ?? 512)}
          onChangeText={(value) => handleTextInputChange('batchSize', parseInt(value, 10))}
          keyboardType="numeric"
          error={!!error}
          disabled={isInitializing}
          style={styles.input}
        />
      </View>
    );
  };

  const renderSettings = () => {
    if (!initialConfig?.settings) return null;

    switch (initialConfig.type) {
      case 'anthropic':
        if (isAnthropicSettings(initialConfig.settings)) {
          return renderAnthropicSettings(initialConfig.settings);
        }
        break;
      case 'huggingface':
        if (isHuggingFaceSettings(initialConfig.settings)) {
          return renderHuggingFaceSettings(initialConfig.settings);
        }
        break;
      case 'openai':
        if (isOpenAISettings(initialConfig.settings)) {
          return renderOpenAISettings(initialConfig.settings);
        }
        break;
      case 'cloud':
        if (isCloudSettings(initialConfig.settings)) {
          return renderCloudSettings(initialConfig.settings);
        }
        break;
      case 'local':
        if (isLocalSettings(initialConfig.settings)) {
          return renderLocalSettings(initialConfig.settings);
        }
        break;
    }
    return null;
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: theme.colors.surface }]}>
        <Text style={[styles.title, { color: theme.colors.onSurface }]}>
          {t(`providers.${providerId}.title`)}
        </Text>
        {(isInitializing || isUpdating) ? (
          <ActivityIndicator style={styles.loader} />
        ) : (
          <Switch
            value={initialConfig?.enabled ?? false}
            onValueChange={handleEnableChange}
            disabled={isInitializing || isUpdating}
          />
        )}
      </View>
      
      {(isInitializing || isUpdating) && (
        <View style={styles.statusContainer}>
          <Text style={[styles.statusText, { color: theme.colors.onSurfaceVariant }]}>
            {isInitializing ? t('providers.status.initializing') : t('providers.status.updating')}
          </Text>
        </View>
      )}
      
      {initialConfig?.enabled && (
        <View style={styles.content}>
          {renderSettings()}
          {error && (
            <HelperText type="error" visible={!!error}>
              {error}
            </HelperText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 17,
  },
  content: {
    padding: 16,
  },
  input: {
    marginBottom: 16,
  },
  loader: {
    marginLeft: 8,
  },
  statusContainer: {
    padding: 16,
  },
  statusText: {
    fontSize: 15,
  },
  inputGroup: {
    marginBottom: 16,
  },
  titleDark: {
    color: '#98989F',
  },
  section: {
    marginBottom: 16,
  },
  listItem: {
    paddingVertical: 8,
  },
}); 