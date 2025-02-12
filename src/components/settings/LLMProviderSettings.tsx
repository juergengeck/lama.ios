import React, { useCallback, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { TextInput, HelperText, List, Switch, ActivityIndicator } from 'react-native-paper';
import type { 
  LLMProviderConfig, 
  CloudProviderConfig,
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  LocalProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand,
  AnthropicSettings,
  CloudLLMSettings,
  HuggingFaceSettings,
  LocalLLMSettings
} from '../../recipes/llm-types';

interface LLMProviderSettingsProps<T extends LLMProviderConfig['type']> {
  providerId: T;
  config?: T extends 'cloud' ? CloudProviderConfig :
           T extends 'anthropic' ? AnthropicProviderConfig :
           T extends 'huggingface' ? HuggingFaceProviderConfig :
           T extends 'local' ? LocalProviderConfig :
           never;
  onUpdate: {
    enable: (update: EnableProviderUpdate) => void;
    updateSettings: (update: UpdateProviderSettingsCommand<T>) => void;
  };
  error?: string;
  isInitializing?: boolean;
}

export function LLMProviderSettings<T extends LLMProviderConfig['type']>({ 
  providerId, 
  config, 
  onUpdate, 
  error,
  isInitializing = false
}: LLMProviderSettingsProps<T>) {
  const { t } = useTranslation('llm');

  // Memoize settings to prevent unnecessary re-renders
  const currentSettings = useMemo(() => config?.settings || {}, [config]) as T extends 'local' ? LocalLLMSettings :
    T extends 'cloud' ? CloudLLMSettings :
    T extends 'anthropic' ? AnthropicSettings :
    T extends 'huggingface' ? HuggingFaceSettings :
    never;

  const handleSettingsUpdate = useCallback(<K extends keyof typeof currentSettings>(
    key: K,
    value: typeof currentSettings[K]
  ) => {
    if (!config) return;

    // Only update if value actually changed
    if (currentSettings[key] === value) return;

    onUpdate.updateSettings({
      settings: {
        ...currentSettings,
        [key]: value
      }
    });
  }, [config, currentSettings, onUpdate]);

  const handleEnableChange = useCallback((enabled: boolean) => {
    if (config?.enabled === enabled) return;
    onUpdate.enable({ enabled });
  }, [config?.enabled, onUpdate]);

  if (!config) return null;

  const renderSettings = () => {
    switch (config.type) {
      case 'cloud':
        return (
          <>
            <TextInput
              label={t('providers.cloud.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('apiKey', value)}
              secureTextEntry
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('providers.cloud.endpoint.title')}
              value={config.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate('endpoint', value)}
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={String(config.settings.temperature ?? 0.7)}
              onChangeText={(value) => handleSettingsUpdate('temperature', parseFloat(value))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
          </>
        );

      case 'anthropic':
        return (
          <>
            <TextInput
              label={t('providers.anthropic.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('apiKey', value)}
              secureTextEntry
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('providers.anthropic.email.title')}
              value={config.settings.email ?? ''}
              onChangeText={(value) => handleSettingsUpdate('email', value)}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('providers.anthropic.model.title')}
              value={config.settings.model ?? ''}
              onChangeText={(value) => handleSettingsUpdate('model', value)}
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={String(config.settings.temperature ?? 0.7)}
              onChangeText={(value) => handleSettingsUpdate('temperature', parseFloat(value))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
          </>
        );

      case 'huggingface':
        return (
          <>
            <TextInput
              label={t('providers.huggingface.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('apiKey', value)}
              secureTextEntry
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('providers.huggingface.endpoint.title')}
              value={config.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate('endpoint', value)}
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('providers.huggingface.model.title')}
              value={config.settings.model ?? ''}
              onChangeText={(value) => handleSettingsUpdate('model', value)}
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={String(config.settings.temperature ?? 0.7)}
              onChangeText={(value) => handleSettingsUpdate('temperature', parseFloat(value))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
          </>
        );

      case 'local':
        return (
          <>
            <TextInput
              label={t('models.parameters.temperature')}
              value={String(config.settings.temperature ?? 0.7)}
              onChangeText={(value) => handleSettingsUpdate('temperature', parseFloat(value))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('models.parameters.threads')}
              value={String(config.settings.threads)}
              onChangeText={(value) => handleSettingsUpdate('threads', parseInt(value, 10))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
            <TextInput
              label={t('models.parameters.batchSize')}
              value={String(config.settings.batchSize)}
              onChangeText={(value) => handleSettingsUpdate('batchSize', parseInt(value, 10))}
              keyboardType="numeric"
              error={!!error}
              disabled={isInitializing}
            />
          </>
        );
    }
  };

  return (
    <View style={styles.container}>
      <List.Item
        title={t(`providers.${providerId}.title`)}
        description={isInitializing ? t('providers.status.initializing') : t(`providers.${providerId}.description`)}
        right={() => (
          isInitializing ? (
            <ActivityIndicator style={styles.loader} />
          ) : (
            <Switch
              value={config.enabled}
              onValueChange={handleEnableChange}
              disabled={isInitializing}
            />
          )
        )}
      />
      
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
    marginVertical: 4,
  },
  content: {
    padding: 16,
    gap: 16
  },
  loader: {
    marginRight: 8
  }
}); 