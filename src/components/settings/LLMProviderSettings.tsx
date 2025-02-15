import React, { useCallback } from 'react';
import { View, StyleSheet, Switch } from 'react-native';
import { TextInput, HelperText, Surface, useTheme, Text, List, Button, Divider } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm-types';

interface LLMProviderSettingsProps {
  providerId: LLMSettings['type'];
  settings: LLMSettings;
  error?: string;
  onUpdate: (update: EnableProviderUpdate | UpdateProviderSettingsCommand) => void;
  onTest?: () => void;
  onReset?: () => void;
}

/**
 * LLM Provider Settings Component
 * Renders settings form for a specific LLM provider
 */
export const LLMProviderSettings: React.FC<LLMProviderSettingsProps> = ({
  providerId,
  settings,
  error,
  onUpdate,
  onTest,
  onReset
}) => {
  const { t } = useTranslation('llm');
  const theme = useTheme();

  const handleSettingsChange = useCallback((update: Partial<LLMSettings>) => {
    onUpdate({ settings: update });
  }, [onUpdate]);

  const handleEnableChange = useCallback((enabled: boolean) => {
    onUpdate({ enabled });
  }, [onUpdate]);

  /**
   * Render Anthropic-specific settings
   * Includes API key, email, and model selection
   */
  const renderAnthropicSettings = () => {
    if (settings.type !== 'anthropic') return null;

    const validModels = [
      'claude-3-opus-20240229',
      'claude-3-sonnet-20240229',
      'claude-3-haiku-20240307',
      'claude-2.1',
      'claude-2',
      'claude-instant-1.2'
    ];

    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.anthropic.apiKey')}
          value={settings.apiKey}
          onChangeText={apiKey => handleSettingsChange({ apiKey })}
          secureTextEntry
          style={styles.input}
          placeholder={t('providers.anthropic.apiKeyPlaceholder')}
        />
        <TextInput
          label={t('providers.anthropic.email')}
          value={settings.email}
          onChangeText={email => handleSettingsChange({ email })}
          style={styles.input}
          placeholder={t('providers.anthropic.emailPlaceholder')}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <View style={styles.modelSection}>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('providers.anthropic.modelDescription')}
          </Text>
          {validModels.map(modelName => (
            <List.Item
              key={modelName}
              title={modelName}
              onPress={() => handleSettingsChange({ model: modelName })}
              left={props => (
                <List.Icon
                  {...props}
                  icon={settings.model === modelName ? 'radiobox-marked' : 'radiobox-blank'}
                />
              )}
            />
          ))}
        </View>
      </View>
    );
  };

  /**
   * Render HuggingFace-specific settings
   * Includes API key, endpoint, and model selection
   */
  const renderHuggingFaceSettings = () => {
    if (settings.type !== 'huggingface') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.huggingface.apiKey')}
          value={settings.apiKey}
          onChangeText={apiKey => handleSettingsChange({ apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.huggingface.endpoint')}
          value={settings.endpoint}
          onChangeText={endpoint => handleSettingsChange({ endpoint })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.huggingface.model')}
          value={settings.model}
          onChangeText={model => handleSettingsChange({ model })}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Render OpenAI-specific settings
   * Includes API key, model, and organization configuration
   */
  const renderOpenAISettings = () => {
    if (settings.type !== 'openai') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.openai.apiKey')}
          value={settings.apiKey}
          onChangeText={apiKey => handleSettingsChange({ apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.openai.organization')}
          value={settings.organization}
          onChangeText={organization => handleSettingsChange({ organization })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.openai.model')}
          value={settings.model}
          onChangeText={model => handleSettingsChange({ model })}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Render Cloud-specific settings
   * Includes API key and endpoint configuration
   */
  const renderCloudSettings = () => {
    if (settings.type !== 'cloud') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.cloud.apiKey')}
          value={settings.apiKey}
          onChangeText={apiKey => handleSettingsChange({ apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.cloud.endpoint')}
          value={settings.endpoint}
          onChangeText={endpoint => handleSettingsChange({ endpoint })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.cloud.model')}
          value={settings.model}
          onChangeText={model => handleSettingsChange({ model })}
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Render Local-specific settings
   * Includes model path, name, and performance settings
   */
  const renderLocalSettings = () => {
    if (settings.type !== 'local') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.local.modelPath')}
          value={settings.modelPath}
          onChangeText={modelPath => handleSettingsChange({ modelPath })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.modelName')}
          value={settings.modelName}
          onChangeText={modelName => handleSettingsChange({ modelName })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.threads')}
          value={settings.threads?.toString()}
          onChangeText={threads => handleSettingsChange({ threads: parseInt(threads, 10) })}
          keyboardType="numeric"
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.batchSize')}
          value={settings.batchSize?.toString()}
          onChangeText={batchSize => handleSettingsChange({ batchSize: parseInt(batchSize, 10) })}
          keyboardType="numeric"
          style={styles.input}
        />
      </View>
    );
  };

  /**
   * Render common settings for all providers
   */
  const renderCommonSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('models.parameters.temperature')}
        value={settings.temperature.toString()}
        onChangeText={temperature => handleSettingsChange({ temperature: parseFloat(temperature) })}
        keyboardType="numeric"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={settings.maxTokens.toString()}
        onChangeText={maxTokens => handleSettingsChange({ maxTokens: parseInt(maxTokens, 10) })}
        keyboardType="numeric"
        style={styles.input}
      />
    </View>
  );

  return (
    <Surface style={[styles.container, { backgroundColor: theme.colors.elevation.level1 }]} elevation={1}>
      <View style={styles.header}>
        <View style={styles.titleContainer}>
          <Text variant="titleMedium" style={{ color: theme.colors.onSurface }}>
            {t(`providers.${providerId}.title`)}
          </Text>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {t(`providers.${providerId}.description`)}
          </Text>
        </View>
        <Switch
          value={settings.enabled}
          onValueChange={handleEnableChange}
        />
      </View>

      {error && (
        <HelperText type="error" visible={!!error}>
          {error}
        </HelperText>
      )}

      {settings.enabled && (
        <>
          <Divider style={styles.divider} />
          
          <View style={styles.content}>
            {renderCommonSettings()}
            {settings.type === 'anthropic' && renderAnthropicSettings()}
            {settings.type === 'huggingface' && renderHuggingFaceSettings()}
            {settings.type === 'openai' && renderOpenAISettings()}
            {settings.type === 'cloud' && renderCloudSettings()}
            {settings.type === 'local' && renderLocalSettings()}
          </View>

          {(onTest || onReset) && (
            <>
              <Divider style={styles.divider} />
              <View style={styles.actions}>
                {onTest && (
                  <Button 
                    mode="contained" 
                    onPress={onTest}
                    style={styles.actionButton}
                  >
                    {t('models.test')}
                  </Button>
                )}
                {onReset && (
                  <Button 
                    mode="outlined" 
                    onPress={onReset}
                    style={styles.actionButton}
                  >
                    {t('models.reset')}
                  </Button>
                )}
              </View>
            </>
          )}
        </>
      )}
    </Surface>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  titleContainer: {
    flex: 1,
    marginRight: 16,
  },
  divider: {
    marginHorizontal: 16,
  },
  content: {
    padding: 16,
    gap: 24,
  },
  section: {
    gap: 8,
  },
  modelSection: {
    marginTop: 8,
    gap: 4,
  },
  input: {
    backgroundColor: 'transparent',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 16,
    gap: 8,
  },
  actionButton: {
    minWidth: 100,
  },
});

export default LLMProviderSettings; 