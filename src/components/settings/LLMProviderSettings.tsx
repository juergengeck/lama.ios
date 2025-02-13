import React, { useCallback } from 'react';
import { View, StyleSheet, Switch, Platform } from 'react-native';
import { TextInput, HelperText, ActivityIndicator, Surface, useTheme, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import type { 
  LLMProviderConfig, 
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  OpenAIProviderConfig,
  CloudProviderConfig,
  LocalProviderConfig,
  EnableProviderUpdate,
  UpdateProviderSettingsCommand
} from '@src/recipes/llm-types';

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
  error,
  isInitializing = false
}: LLMProviderSettingsProps<T>) {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const { updateProvider } = useSettings();

  const handleEnableChange = useCallback(async (enabled: boolean) => {
    try {
      await updateProvider.enable(providerId, { enabled });
    } catch (err) {
      console.error(`[LLMSettings] Failed to toggle provider ${providerId}:`, err);
    }
  }, [providerId, updateProvider]);

  const handleSettingsUpdate = useCallback(async (settings: Partial<typeof config.settings>) => {
    try {
      await updateProvider.updateSettings(providerId, {
        settings: {
          ...config.settings,
          ...settings
        }
      } as UpdateProviderSettingsCommand<T>);
    } catch (err) {
      console.error(`[LLMSettings] Failed to update ${providerId} settings:`, err);
    }
  }, [providerId, config.settings, updateProvider]);

  const renderAnthropicSettings = (settings: AnthropicProviderConfig['settings']) => (
    <>
      <TextInput
        mode="outlined"
        label={t('providers.anthropic.apiKey')}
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
        label={t('providers.anthropic.email')}
        value={settings.email}
        onChangeText={(value) => handleSettingsUpdate({ email: value })}
        error={!!error}
        disabled={isInitializing}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TextInput
        mode="outlined"
        label={t('providers.anthropic.model')}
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
  }
}); 