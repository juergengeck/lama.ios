import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { TextInput, HelperText, List, Switch } from 'react-native-paper';
import type { 
  LLMProviderConfig, 
  CloudProviderConfig,
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  LocalProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand
} from '@src/recipes/LLMRecipes';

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
}

export function LLMProviderSettings<T extends LLMProviderConfig['type']>({ 
  providerId, 
  config, 
  onUpdate, 
  error 
}: LLMProviderSettingsProps<T>) {
  const { t } = useTranslation('llm');

  if (!config) return null;

  const handleSettingsUpdate = (settingsUpdate: Partial<typeof config.settings>) => {
    onUpdate.updateSettings({
      type: config.type,
      settings: {
        ...config.settings,
        ...settingsUpdate
      }
    } as UpdateProviderSettingsCommand<T>);
  };

  const renderSettings = () => {
    switch (config.type) {
      case 'cloud':
        return (
          <>
            <TextInput
              label={t('providers.cloud.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
              secureTextEntry
              error={!!error}
            />
            <TextInput
              label={t('providers.cloud.endpoint.title')}
              value={config.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
              error={!!error}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={config.settings.temperature.toString()}
              onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
              keyboardType="numeric"
              error={!!error}
            />
          </>
        );

      case 'anthropic':
        return (
          <>
            <TextInput
              label={t('providers.anthropic.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
              secureTextEntry
              error={!!error}
            />
            <TextInput
              label={t('providers.anthropic.model.title')}
              value={config.settings.model}
              onChangeText={(value) => handleSettingsUpdate({ model: value as 'claude3' | 'claude2' | 'claudeInstant' })}
              error={!!error}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={config.settings.temperature.toString()}
              onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
              keyboardType="numeric"
              error={!!error}
            />
          </>
        );

      case 'huggingface':
        return (
          <>
            <TextInput
              label={t('providers.huggingface.apiKey.title')}
              value={config.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
              secureTextEntry
              error={!!error}
            />
            <TextInput
              label={t('providers.huggingface.endpoint.title')}
              value={config.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
              error={!!error}
            />
            <TextInput
              label={t('providers.huggingface.model.title')}
              value={config.settings.model}
              onChangeText={(value) => handleSettingsUpdate({ model: value })}
              error={!!error}
            />
            <TextInput
              label={t('models.parameters.temperature')}
              value={config.settings.temperature.toString()}
              onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
              keyboardType="numeric"
              error={!!error}
            />
          </>
        );

      case 'local':
        return (
          <>
            <TextInput
              label={t('models.parameters.temperature')}
              value={config.settings.temperature.toString()}
              onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) })}
              keyboardType="numeric"
              error={!!error}
            />
            <TextInput
              label={t('models.parameters.threads')}
              value={config.settings.threads.toString()}
              onChangeText={(value) => handleSettingsUpdate({ threads: parseInt(value, 10) })}
              keyboardType="numeric"
              error={!!error}
            />
            <TextInput
              label={t('models.parameters.batchSize')}
              value={config.settings.batchSize.toString()}
              onChangeText={(value) => handleSettingsUpdate({ batchSize: parseInt(value, 10) })}
              keyboardType="numeric"
              error={!!error}
            />
          </>
        );
    }
  };

  return (
    <View style={styles.container}>
      <List.Item
        title={t(`providers.${providerId}.title`)}
        description={t(`providers.${providerId}.description`)}
        right={() => (
          <Switch
            value={config.enabled}
            onValueChange={(enabled) => onUpdate.enable({ enabled })}
          />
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
  }
}); 