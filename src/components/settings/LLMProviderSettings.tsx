import React, { useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { TextInput, HelperText, Surface, Text, List, Button, Divider, IconButton, Switch, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LLMSettings, UpdateProviderSettingsCommand } from '@src/recipes/llm';
import { useInstance } from '@src/providers/app';

interface ApiKeyEntry {
  apiKey: string;
  lastUpdated: number;
}

interface LLMProviderSettingsProps {
  providerId: LLMSettings['type'];
  settings: LLMSettings;
  onUpdate: (update: UpdateProviderSettingsCommand | { enabled: boolean; settings?: Partial<LLMSettings> }) => Promise<void>;
  onTest?: () => void;
  onReset?: () => void;
  error?: string;
}

const ANTHROPIC_MODELS = [
  'opus-20240229',
  'sonnet-20240229',
  'haiku-20240307',
  '2.1',
  '2.0',
  'instant-1.2'
] as const;

export function LLMProviderSettings({ providerId, settings, onUpdate, onTest, onReset, error }: LLMProviderSettingsProps) {
  const theme = useTheme();
  const { t } = useTranslation('llm');
  const [expanded, setExpanded] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeyOwner, setApiKeyOwner] = useState(settings.apiKeyOwner || '');
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const { instance } = useInstance();

  useEffect(() => {
    const checkApiKey = async () => {
      const settings = await instance?.settingsManager?.getValue('llm');
      setHasStoredKey(!!settings?.apiKeys?.[providerId]);
    };
    checkApiKey();
  }, [providerId, instance?.settingsManager]);

  useEffect(() => {
    console.log(`[LLMProviderSettings] Settings for ${providerId}:`, {
      enabled: settings.enabled,
      llmName: settings.llmName,
      apiKeyOwner: settings.apiKeyOwner,
      email: settings.email,
      organization: settings.organization,
      endpoint: settings.endpoint,
      modelPath: settings.modelPath,
      lastUpdated: settings.lastUpdated
    });
  }, [providerId, settings]);

  const handleSettingsUpdate = useCallback(async (update: Partial<LLMSettings>) => {
    // Only update UI state
    if (update.apiKeyOwner) {
      setApiKeyOwner(update.apiKeyOwner);
      return;
    }
    // Other settings can go through
    await onUpdate({ settings: update });
  }, [onUpdate]);

  const handleEnableProvider = useCallback(async (enabled: boolean) => {
    if (!enabled) {
      await onUpdate({ enabled });
      return;
    }

    try {
      // When enabling, first store API key if we have one
      if (apiKeyInput && instance?.settingsManager) {
        const settings = await instance.settingsManager.getValue('llm') || {
          $type$: 'Settings.llm',
          providers: {},
          apiKeys: {},
          summaryConfig: { enabled: false, maxLength: 500 }
        };
        
        // Store API key first
        await instance.settingsManager.setValue('llm', {
          ...settings,
          apiKeys: {
            ...settings.apiKeys,
            [providerId]: apiKeyInput
          }
        });

        // Wait a moment for the settings to propagate
        await new Promise(resolve => setTimeout(resolve, 100));
        
        setApiKeyInput('');
        setHasStoredKey(true);
      }

      // Then enable with all current settings
      await onUpdate({ 
        enabled,
        settings: {
          ...settings,
          apiKeyOwner
        }
      });
    } catch (error) {
      console.error('[LLMProviderSettings] Failed to enable provider:', error);
      // Let the error propagate up
      throw error;
    }
  }, [onUpdate, settings, apiKeyOwner, apiKeyInput, instance?.settingsManager, providerId]);

  const renderAnthropicSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.anthropic.apiKey')}
        value={hasStoredKey && !apiKeyInput ? '● ● ● ● ● ●' : apiKeyInput}
        onChangeText={setApiKeyInput}
        onSubmitEditing={() => handleSettingsUpdate({ apiKeyOwner: apiKeyOwner })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.anthropic.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={settings.temperature?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) || 0.7 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={settings.maxTokens?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value) || 2048 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <View style={styles.modelSection}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('providers.anthropic.modelDescription')}
        </Text>
        {ANTHROPIC_MODELS.map(modelName => (
          <List.Item
            key={modelName}
            title={modelName}
            onPress={() => handleSettingsUpdate({ llmName: modelName })}
            right={props => (
              <Switch
                {...props}
                value={settings.llmName === modelName}
                onValueChange={() => handleSettingsUpdate({ llmName: modelName })}
                color={theme.colors.primary}
                disabled={!settings.enabled}
              />
            )}
          />
        ))}
      </View>
    </View>
  );

  const renderOpenAISettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.openai.apiKey')}
        value={hasStoredKey && !apiKeyInput ? '● ● ● ● ● ●' : apiKeyInput}
        onChangeText={setApiKeyInput}
        onSubmitEditing={() => handleSettingsUpdate({ apiKeyOwner: apiKeyOwner })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.openai.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('providers.openai.organization')}
        value={settings.organization}
        onChangeText={(value) => handleSettingsUpdate({ organization: value })}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={settings.temperature?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) || 0.7 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={settings.maxTokens?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value) || 2048 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <View style={styles.modelSection}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('providers.openai.modelDescription')}
        </Text>
        {['gpt-4-turbo', 'gpt-4', 'gpt-3.5-turbo'].map(modelName => (
          <List.Item
            key={modelName}
            title={modelName}
            onPress={() => handleSettingsUpdate({ llmName: modelName })}
            right={props => (
              <Switch
                {...props}
                value={settings.llmName === modelName}
                onValueChange={() => handleSettingsUpdate({ llmName: modelName })}
                color={theme.colors.primary}
                disabled={!settings.enabled}
              />
            )}
          />
        ))}
      </View>
    </View>
  );

  const renderCloudSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.cloud.apiKey')}
        value={hasStoredKey && !apiKeyInput ? '● ● ● ● ● ●' : apiKeyInput}
        onChangeText={setApiKeyInput}
        onSubmitEditing={() => handleSettingsUpdate({ apiKeyOwner: apiKeyOwner })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.cloud.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('providers.cloud.endpoint')}
        value={settings.endpoint}
        onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={settings.temperature?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) || 0.7 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={settings.maxTokens?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value) || 2048 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <View style={styles.modelSection}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('providers.cloud.modelDescription')}
        </Text>
        {['mixtral-8x7b', 'llama-2-70b', 'mistral-7b'].map(modelName => (
          <List.Item
            key={modelName}
            title={modelName}
            onPress={() => handleSettingsUpdate({ llmName: modelName })}
            right={props => (
              <Switch
                {...props}
                value={settings.llmName === modelName}
                onValueChange={() => handleSettingsUpdate({ llmName: modelName })}
                color={theme.colors.primary}
                disabled={!settings.enabled}
              />
            )}
          />
        ))}
      </View>
    </View>
  );

  const renderLocalSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.local.modelPath')}
        value={settings.modelPath}
        onChangeText={(value) => handleSettingsUpdate({ modelPath: value })}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={settings.temperature?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ temperature: parseFloat(value) || 0.7 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={settings.maxTokens?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ maxTokens: parseInt(value) || 2048 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <View style={styles.modelSection}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('providers.local.modelDescription')}
        </Text>
        {['llama-2-7b-chat', 'mistral-7b-instruct', 'phi-2'].map(modelName => (
          <List.Item
            key={modelName}
            title={modelName}
            onPress={() => handleSettingsUpdate({ llmName: modelName })}
            right={props => (
              <Switch
                {...props}
                value={settings.llmName === modelName}
                onValueChange={() => handleSettingsUpdate({ llmName: modelName })}
                color={theme.colors.primary}
                disabled={!settings.enabled}
              />
            )}
          />
        ))}
      </View>
      <TextInput
        label={t('providers.local.threads')}
        value={settings.threads?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ threads: parseInt(value) || 4 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.local.batchSize')}
        value={settings.batchSize?.toString()}
        onChangeText={(value) => handleSettingsUpdate({ batchSize: parseInt(value) || 512 })}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
    </View>
  );

  return (
    <Surface style={styles.container} elevation={1}>
      <View style={[styles.containerInner, { backgroundColor: theme.colors.elevation.level1 }]}>
        <TouchableOpacity onPress={() => setExpanded(!expanded)}>
          <View style={styles.header}>
            <View style={styles.titleContainer}>
              <Text variant="titleMedium" style={{ color: theme.colors.onSurface }}>
                {t(`providers.${providerId}.title`)}
              </Text>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {t(`providers.${providerId}.description`)}
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Switch
                value={settings.enabled}
                onValueChange={handleEnableProvider}
                color={theme.colors.primary}
              />
              <IconButton
                icon={expanded ? 'chevron-up' : 'chevron-down'}
                onPress={() => setExpanded(!expanded)}
              />
            </View>
          </View>
        </TouchableOpacity>

        {error && (
          <HelperText type="error" visible={!!error}>
            {error}
          </HelperText>
        )}

        {expanded && (
          <>
            <Divider style={styles.divider} />
            <View style={styles.content}>
              {providerId === 'anthropic' && renderAnthropicSettings()}
              {providerId === 'openai' && renderOpenAISettings()}
              {providerId === 'cloud' && renderCloudSettings()}
              {providerId === 'local' && renderLocalSettings()}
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
                      disabled={!settings.enabled}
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
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    marginBottom: 16,
  },
  containerInner: {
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  divider: {
    marginHorizontal: 16,
  },
  content: {
    padding: 16,
    gap: 24,
  },
  section: {
    gap: 16,
    marginBottom: 16,
  },
  modelSection: {
    marginTop: 8,
    gap: 4,
  },
  input: {
    backgroundColor: 'transparent',
    marginBottom: 8,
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