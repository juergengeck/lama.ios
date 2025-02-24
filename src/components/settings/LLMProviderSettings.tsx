import React, { useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { TextInput, HelperText, Surface, Text, List, Button, Divider, IconButton, Switch, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LLMSettings, UpdateProviderSettingsCommand } from '@src/recipes/llm';
import { useInstance } from '@src/providers/app';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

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
  const [ownerPersonId, setOwnerPersonId] = useState<SHA256IdHash<Person>>();

  const [localSettings, setLocalSettings] = useState({
    temperature: settings.temperature?.toString() || '0.7',
    maxTokens: settings.maxTokens?.toString() || '2048',
    organization: settings.organization || '',
    endpoint: settings.endpoint || '',
    modelPath: settings.modelPath || '',
    threads: settings.threads?.toString() || '4',
    batchSize: settings.batchSize?.toString() || '512'
  });

  // Update local state when props change
  useEffect(() => {
    setLocalSettings({
      temperature: settings.temperature?.toString() || '0.7',
      maxTokens: settings.maxTokens?.toString() || '2048',
      organization: settings.organization || '',
      endpoint: settings.endpoint || '',
      modelPath: settings.modelPath || '',
      threads: settings.threads?.toString() || '4',
      batchSize: settings.batchSize?.toString() || '512'
    });
    setApiKeyOwner(settings.apiKeyOwner || '');
  }, [settings]);

  // Check for stored API key
  useEffect(() => {
    const checkApiKey = async () => {
      if (!instance?.settingsManager) return;
      const security = await instance.settingsManager.getValue('security');
      const hasKey = !!security?.apiKeys?.[providerId]?.key;
      setHasStoredKey(hasKey);
    };
    checkApiKey();
  }, [providerId, instance?.settingsManager]);

  // Get owner ID from profile
  useEffect(() => {
    const getOwnerId = async () => {
      if (instance?.leuteModel) {
        const me = await instance.leuteModel.me();
        const profile = await me.mainProfile();
        if (profile) {
          setOwnerPersonId(profile.personId);
        }
      }
    };
    getOwnerId();
  }, [instance?.leuteModel]);

  useEffect(() => {
    console.log(`[LLMProviderSettings] Settings for ${providerId}:`, {
      enabled: settings.enabled,
      llmName: settings.llmName,
      apiKeyOwner: settings.apiKeyOwner,
      organization: settings.organization,
      endpoint: settings.endpoint,
      modelPath: settings.modelPath,
      lastUpdated: settings.lastUpdated
    });
  }, [providerId, settings]);

  const handleSettingsUpdate = useCallback(async (update: Partial<LLMSettings>) => {
    if (update.apiKeyOwner) {
      setApiKeyOwner(update.apiKeyOwner);
    }
    await onUpdate({ settings: update });
  }, [onUpdate]);

  const handleSettingsSubmit = useCallback(async () => {
    const update: Partial<LLMSettings> = {
      temperature: parseFloat(localSettings.temperature) || 0.7,
      maxTokens: parseInt(localSettings.maxTokens) || 2048,
      organization: localSettings.organization,
      endpoint: localSettings.endpoint,
      modelPath: localSettings.modelPath,
      threads: parseInt(localSettings.threads) || 4,
      batchSize: parseInt(localSettings.batchSize) || 512
    };
    await handleSettingsUpdate(update);
  }, [localSettings, handleSettingsUpdate]);

  const handleEnableToggle = useCallback(async () => {
    if (!settings.enabled) {
      try {
        // When enabling, first store API key if we have one
        if (apiKeyInput && instance?.settingsManager) {
          // Store API key in secure storage
          await instance.settingsManager.storeProviderApiKey(
            providerId, 
            apiKeyInput,
            apiKeyOwner // API key owner for documentation
          );
          setApiKeyInput('');
          setHasStoredKey(true);
        }
        
        // Enable provider - this will trigger activation which updates version store
        await onUpdate({ enabled: true });
      } catch (error) {
        console.error('[LLMProviderSettings] Failed to enable provider:', error);
        setHasStoredKey(false);
        throw error;
      }
    } else {
      // When disabling, just update the enabled state
      await onUpdate({ enabled: false });
    }
  }, [onUpdate, apiKeyInput, instance?.settingsManager, providerId, settings.enabled, apiKeyOwner]);

  const handleApiKeySubmit = useCallback(async () => {
    if (!apiKeyInput || !instance?.settingsManager) return;

    try {
      // Store API key in secure storage
      await instance.settingsManager.storeProviderApiKey(
        providerId,
        apiKeyInput,
        apiKeyOwner // API key owner for documentation
      );
      
      // Clear input and update local state
      setApiKeyInput('');
      setHasStoredKey(true);
    } catch (error) {
      console.error('[LLMProviderSettings] Failed to store API key:', error);
      throw error;
    }
  }, [apiKeyInput, instance?.settingsManager, providerId, apiKeyOwner]);

  const handleRemoveApiKey = useCallback(async () => {
    if (!instance?.settingsManager) return;

    try {
      // Remove API key from secure storage only
      await instance.settingsManager.removeProviderApiKey(providerId);
      
      // Update local state
      setHasStoredKey(false);
      setApiKeyInput('');
    } catch (error) {
      console.error('[LLMProviderSettings] Failed to remove API key:', error);
      throw error;
    }
  }, [instance?.settingsManager, providerId]);

  const renderApiKeyInput = (label: string) => (
    <View style={styles.apiKeyContainer}>
      <TextInput
        label={label}
        value={hasStoredKey && !apiKeyInput ? '•'.repeat(32) : apiKeyInput}
        onChangeText={setApiKeyInput}
        onSubmitEditing={handleApiKeySubmit}
        mode="outlined"
        style={styles.apiKeyInput}
        secureTextEntry={!hasStoredKey || !!apiKeyInput}
      />
      {hasStoredKey && (
        <IconButton
          icon="check-circle"
          iconColor="#4CAF50"
          onPress={handleRemoveApiKey}
          style={[styles.statusIcon, { backgroundColor: 'transparent' }]}
        />
      )}
      {apiKeyInput && !hasStoredKey && (
        <IconButton
          icon="check"
          mode="contained"
          onPress={handleApiKeySubmit}
          style={styles.saveButton}
        />
      )}
    </View>
  );

  const renderAnthropicSettings = () => (
    <View style={styles.section}>
      {renderApiKeyInput(t('providers.anthropic.apiKey'))}
      <TextInput
        label={t('providers.anthropic.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        onBlur={() => handleSettingsUpdate({ apiKeyOwner })}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={localSettings.temperature}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, temperature: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={localSettings.maxTokens}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, maxTokens: value }))}
        onBlur={handleSettingsSubmit}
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
      {renderApiKeyInput(t('providers.openai.apiKey'))}
      <TextInput
        label={t('providers.openai.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        onBlur={() => handleSettingsUpdate({ apiKeyOwner })}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('providers.openai.organization')}
        value={localSettings.organization}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, organization: value }))}
        onBlur={handleSettingsSubmit}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={localSettings.temperature}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, temperature: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={localSettings.maxTokens}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, maxTokens: value }))}
        onBlur={handleSettingsSubmit}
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

  const renderHuggingFaceSettings = () => (
    <View style={styles.section}>
      {renderApiKeyInput(t('providers.huggingface.apiKey'))}
      <TextInput
        label={t('providers.huggingface.apiKeyOwner')}
        value={apiKeyOwner}
        onChangeText={setApiKeyOwner}
        onBlur={() => handleSettingsUpdate({ apiKeyOwner })}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <TextInput
        label={t('providers.huggingface.endpoint')}
        value={localSettings.endpoint}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, endpoint: value }))}
        onBlur={handleSettingsSubmit}
        mode="outlined"
        style={styles.input}
        placeholder={t('providers.huggingface.endpointPlaceholder')}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={localSettings.temperature}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, temperature: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={localSettings.maxTokens}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, maxTokens: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <View style={styles.modelSection}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('providers.huggingface.modelDescription')}
        </Text>
        {[
          'mistralai/Mixtral-8x7B-Instruct-v0.1',
          'meta-llama/Llama-2-70b-chat-hf',
          'mistralai/Mistral-7B-Instruct-v0.1'
        ].map(modelName => (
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
        value={localSettings.modelPath}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, modelPath: value }))}
        onBlur={handleSettingsSubmit}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.temperature')}
        value={localSettings.temperature}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, temperature: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={localSettings.maxTokens}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, maxTokens: value }))}
        onBlur={handleSettingsSubmit}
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
        value={localSettings.threads}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, threads: value }))}
        onBlur={handleSettingsSubmit}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.local.batchSize')}
        value={localSettings.batchSize}
        onChangeText={(value) => setLocalSettings(prev => ({ ...prev, batchSize: value }))}
        onBlur={handleSettingsSubmit}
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
              {error && (
                <HelperText type="error" visible={true} style={styles.error}>
                  {error}
                </HelperText>
              )}
            </View>
            <View style={styles.headerActions}>
              <Switch
                value={settings.enabled}
                onValueChange={handleEnableToggle}
                color={theme.colors.primary}
              />
              <IconButton
                icon={expanded ? 'chevron-up' : 'chevron-down'}
                onPress={() => setExpanded(!expanded)}
              />
            </View>
          </View>
        </TouchableOpacity>

        {expanded && (
          <>
            <Divider style={styles.divider} />
            <View style={styles.content}>
              {providerId === 'anthropic' && renderAnthropicSettings()}
              {providerId === 'openai' && renderOpenAISettings()}
              {providerId === 'huggingface' && renderHuggingFaceSettings()}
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
  apiKeyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  apiKeyInput: {
    flex: 1,
    backgroundColor: 'transparent',
    marginBottom: 8,
  },
  statusIcon: {
    marginBottom: 8,
  },
  saveButton: {
    marginBottom: 8,
  },
  error: {
    marginTop: 4,
    marginBottom: 0
  },
});