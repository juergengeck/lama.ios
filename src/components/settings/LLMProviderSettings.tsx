import React, { useCallback, useState } from 'react';
import { View, StyleSheet, Switch, Platform } from 'react-native';
import { TextInput, HelperText, ActivityIndicator, Surface, useTheme, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { useOne } from '@src/providers/app/OneProvider';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { 
  LLMProviderConfig, 
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  OpenAIProviderConfig,
  CloudProviderConfig,
  LocalProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand,
  AnthropicSettings
} from '@src/recipes/llm-types';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';

interface AppModel extends BaseModel {
  owner?: {
    email?: string;
  };
  leuteModel?: LeuteModel;
  topicModel?: TopicModel;
  settingsManager: {
    getValue: (key: string) => Promise<any>;
    setValue: (key: string, value: any) => Promise<void>;
  };
}

interface ProviderState {
  error?: string;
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
}

export function LLMProviderSettings<T extends LLMProviderConfig['type']>({ 
  providerId, 
  config, 
  error: propError,
  isInitializing = false
}: LLMProviderSettingsProps<T>) {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { updateProvider } = useSettings();
  const { instance } = useOne() as { instance?: AppModel };
  const ownerEmail = instance?.owner?.email;
  const [state, setState] = useState<ProviderState>({});
  const error = propError || state.error;

  // Type guard for Anthropic config
  const isAnthropicConfig = (config: LLMProviderConfig): config is AnthropicProviderConfig => {
    return config.type === 'anthropic';
  };

  // Type guard for Anthropic settings
  const isAnthropicSettings = (settings: any): settings is AnthropicSettings => {
    return settings && typeof settings === 'object' && 'email' in settings;
  };

  const handleSettingsUpdate = useCallback(async (settings: Partial<typeof config.settings>) => {
    try {
      console.log(`[LLMSettings] Updating ${providerId} settings:`, {
        current: config.settings,
        update: settings
      });
      
      // For Anthropic, handle settings differently
      if (isAnthropicConfig(config)) {
        const currentSettings = config.settings as AnthropicSettings;
        const typedSettings = settings as Partial<AnthropicSettings>;
        
        // Create merged settings with proper typing
        const mergedSettings: AnthropicSettings = {
          ...currentSettings,
          ...typedSettings,
          // Ensure email is preserved and properly set
          email: typedSettings.email !== undefined ? typedSettings.email : (currentSettings.email || ownerEmail || '')
        };

        // First store in SecureStore if needed
        if ('apiKey' in typedSettings) {
          await updateProvider.updateSettings(providerId, {
            settings: {
              ...mergedSettings,
              apiKey: typedSettings.apiKey
            }
          } as UpdateProviderSettingsCommand<T>);
        }

        // Then update the rest of the settings
        await updateProvider.updateSettings(providerId, {
          settings: mergedSettings
        } as UpdateProviderSettingsCommand<T>);
      } else {
        // For other providers, just merge settings
        const mergedSettings = {
          ...config.settings,
          ...settings
        };

        await updateProvider.updateSettings(providerId, {
          settings: mergedSettings
        } as UpdateProviderSettingsCommand<T>);
      }
    } catch (err) {
      console.error(`[LLMSettings] Failed to update ${providerId} settings:`, err);
    }
  }, [providerId, config, ownerEmail, updateProvider]);

  const handleEnableChange = useCallback(async (enabled: boolean) => {
    try {
      setState({ error: undefined }); // Clear any previous errors
      
      // For Anthropic, ensure prerequisites are met when enabling
      if (enabled && isAnthropicConfig(config)) {
        const currentSettings = config.settings as AnthropicSettings;
        
        // First persist all settings
        const settingsToUpdate: Partial<AnthropicSettings> = {
          ...currentSettings,
          email: ownerEmail || currentSettings.email || ''
        };
        
        // Ensure settings are persisted before proceeding
        await handleSettingsUpdate(settingsToUpdate);

        // Then create Profile and Topic if needed
        if (instance?.leuteModel && instance?.topicModel) {
          console.log('[LLMSettings] Creating Profile and Topic for Anthropic...');
          
          // Get or create the profile
          const me = await instance.leuteModel.me();
          let profile = await me.mainProfile();
          
          if (!profile) {
            console.log('[LLMSettings] Creating new profile...');
            const mainIdentity = await instance.leuteModel.myMainIdentity();
            profile = await instance.leuteModel.createProfileForPerson(
              mainIdentity,
              mainIdentity
            );

            // Set profile details
            await instance.settingsManager.setValue('profile.name', ownerEmail || 'User');
            if (ownerEmail) {
              await instance.settingsManager.setValue('profile.email', ownerEmail);
            }
            await profile.saveAndLoad();
          }

          // Get or create the topic
          if (profile) {
            const topics = await instance.topicModel.topics;
            const topicList = Object.values(topics).filter(t => t && typeof t !== 'function');
            
            if (!topicList.length) {
              console.log('[LLMSettings] Creating new topic...');
              await instance.topicModel.createGroupTopic(
                'General',
                undefined,
                profile.personId
              );
            }
          }
        }
      }

      // Finally enable the provider
      await updateProvider.enable(providerId, { enabled });
    } catch (err) {
      console.error(`[LLMSettings] Failed to toggle provider ${providerId}:`, err);
      setState({ 
        error: err instanceof Error ? err.message : 'Failed to toggle provider'
      });
    }
  }, [providerId, config, ownerEmail, instance, handleSettingsUpdate, updateProvider]);

  const renderAnthropicSettings = (settings: AnthropicProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.anthropic.apiKey')}
        value={settings.apiKey || ''}
        onChangeText={(value) => {
          console.log('[LLMSettings] Updating Anthropic API key');
          handleSettingsUpdate({
            apiKey: value
          });
        }}
        secureTextEntry
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.anthropic.email')}
        value={isAnthropicConfig(config) ? 
          ((config.settings as AnthropicSettings).email || ownerEmail || '') : ''}
        onChangeText={(value) => {
          if (isAnthropicConfig(config)) {
            console.log('[LLMSettings] Updating Anthropic email:', value);
            handleSettingsUpdate({
              email: value || ownerEmail || ''
            } as Partial<AnthropicSettings>);
          }
        }}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.anthropic.model')}
        value={settings.model || ''}
        onChangeText={(value) => {
          console.log('[LLMSettings] Updating Anthropic model:', value);
          handleSettingsUpdate({
            ...settings,
            model: value
          });
        }}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
      />
    </>
  );

  const renderHuggingFaceSettings = (settings: HuggingFaceProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.huggingface.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.huggingface.endpoint')}
        value={settings.endpoint}
        onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.huggingface.model')}
        value={settings.model ?? ''}
        onChangeText={(value) => handleSettingsUpdate({ model: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.maxTokens')}
        value={String(settings.maxTokens ?? 4096)}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.temperature')}
        value={String(settings.temperature ?? 0.7)}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
    </>
  );

  const renderOpenAISettings = (settings: OpenAIProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.openai.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.openai.model')}
        value={settings.model ?? ''}
        onChangeText={(value) => handleSettingsUpdate({ model: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.openai.organization')}
        value={settings.organization ?? ''}
        onChangeText={(value) => handleSettingsUpdate({ organization: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.maxTokens')}
        value={String(settings.maxTokens ?? 4096)}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.temperature')}
        value={String(settings.temperature ?? 0.7)}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
    </>
  );

  const renderCloudSettings = (settings: CloudProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.cloud.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.cloud.endpoint')}
        value={settings.endpoint}
        onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.maxTokens')}
        value={String(settings.maxTokens ?? 4096)}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.temperature')}
        value={String(settings.temperature ?? 0.7)}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
    </>
  );

  const renderLocalSettings = (settings: LocalProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.local.modelPath')}
        value={settings.modelPath}
        onChangeText={(value) => handleSettingsUpdate({ modelPath: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.local.modelName')}
        value={settings.modelName}
        onChangeText={(value) => handleSettingsUpdate({ modelName: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.local.threads')}
        value={String(settings.threads ?? 1)}
        onChangeText={(value) => handleSettingsUpdate({ threads: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('providers.local.batchSize')}
        value={String(settings.batchSize ?? 512)}
        onChangeText={(value) => handleSettingsUpdate({ batchSize: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.maxTokens')}
        value={String(settings.maxTokens ?? 4096)}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value, 10) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
      <TextInput
        mode="outlined"
        label={t('models.parameters.temperature')}
        value={String(settings.temperature ?? 0.7)}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
        keyboardType="numeric"
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
      />
    </>
  );

  const renderSettings = () => {
    switch (config.type) {
      case 'anthropic':
        return renderAnthropicSettings(config.settings);
      case 'huggingface':
        return renderHuggingFaceSettings(config.settings);
      case 'openai':
        return renderOpenAISettings(config.settings);
      case 'cloud':
        return renderCloudSettings(config.settings);
      case 'local':
        return renderLocalSettings(config.settings);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: theme.colors.surface }]}>
        <Text style={[styles.title, { color: theme.colors.onSurface }]}>
          {t(`providers.${providerId}.title`)}
        </Text>
        {isInitializing ? (
          <ActivityIndicator style={styles.loader} />
        ) : (
          <Switch
            value={config.enabled}
            onValueChange={handleEnableChange}
            disabled={isInitializing}
          />
        )}
      </View>
      
      {isInitializing && (
        <View style={styles.statusContainer}>
          <Text style={[styles.statusText, { color: theme.colors.onSurfaceVariant }]}>
            {t('providers.status.initializing')}
          </Text>
        </View>
      )}
      
      {config.enabled && (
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
}); 