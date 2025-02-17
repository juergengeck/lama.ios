import React, { useCallback, useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, Switch, TouchableOpacity } from 'react-native';
import { TextInput, HelperText, Surface, useTheme, Text, List, Button, Divider, IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/types/llm';
import { useInstance } from '@src/providers/app/useInstance';

interface LLMProviderSettingsProps {
  providerId: LLMSettings['type'];
  settings: LLMSettings;
  error?: string;
  onUpdate: (update: EnableProviderUpdate | UpdateProviderSettingsCommand) => void;
  onTest?: () => void;
  onReset?: () => void;
  onError?: (error: Error) => void;
}

interface FormState extends Omit<Partial<LLMSettings>, 'temperature' | 'maxTokens' | 'threads' | 'batchSize'> {
  temperature: string;
  maxTokens: string;
  threads?: string;
  batchSize?: string;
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
  onReset,
  onError
}) => {
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { instance } = useInstance();
  
  // Local state for form inputs
  const [formState, setFormState] = useState<FormState>({
    name: settings.name || '',
    type: settings.type || 'local',
    enabled: settings.enabled ?? false,
    temperature: (settings.temperature ?? 0.7).toString(),
    maxTokens: (settings.maxTokens ?? 2048).toString(),
    llmName: settings.llmName || '',
    apiKey: settings.apiKey || '',
    email: settings.email || '',
    endpoint: settings.endpoint || '',
    organization: settings.organization || '',
    modelPath: settings.modelPath || '',
    threads: settings.threads?.toString() || '',
    batchSize: settings.batchSize?.toString() || '',
  });

  // Update local state when settings change
  useEffect(() => {
    // Only update if the values are different to prevent unnecessary state updates
    const newState = {
      name: settings.name || '',
      type: settings.type || 'local',
      enabled: settings.enabled ?? false,
      temperature: (settings.temperature ?? 0.7).toString(),
      maxTokens: (settings.maxTokens ?? 2048).toString(),
      llmName: settings.llmName || '',
      apiKey: settings.apiKey || '',
      email: settings.email || '',
      endpoint: settings.endpoint || '',
      organization: settings.organization || '',
      modelPath: settings.modelPath || '',
      threads: settings.threads?.toString() || '',
      batchSize: settings.batchSize?.toString() || '',
    };

    // Only update if values actually changed
    if (JSON.stringify(newState) !== JSON.stringify(formState)) {
      setFormState(newState);
    }
  }, [
    settings.name,
    settings.type,
    settings.enabled,
    settings.temperature,
    settings.maxTokens,
    settings.llmName,
    settings.apiKey,
    settings.email,
    settings.endpoint,
    settings.organization,
    settings.modelPath,
    settings.threads,
    settings.batchSize,
  ]);

  // Handle local state changes
  const handleLocalChange = useCallback((key: keyof FormState, value: string) => {
    setFormState(prev => ({ ...prev, [key]: value }));
  }, []);

  // Handle settings update on blur
  const handleSettingsUpdate = useCallback((update: Partial<LLMSettings>) => {
    console.log('[LLMProviderSettings] handleSettingsUpdate:', { providerId, update });
    // Ensure we're passing the full update with proper types
    const typedUpdate = {
      ...update,
      // Convert numeric fields if needed
      ...(update.temperature !== undefined && { temperature: parseFloat(update.temperature.toString()) }),
      ...(update.maxTokens !== undefined && { maxTokens: parseInt(update.maxTokens.toString(), 10) }),
      ...(update.threads !== undefined && { threads: parseInt(update.threads.toString(), 10) }),
      ...(update.batchSize !== undefined && { batchSize: parseInt(update.batchSize.toString(), 10) })
    };
    onUpdate({ settings: { ...settings, ...typedUpdate } });
  }, [onUpdate, settings, providerId]);

  // Handle immediate settings update (for non-text fields)
  const handleImmediateUpdate = useCallback((update: Partial<LLMSettings>) => {
    console.log('[LLMProviderSettings] handleImmediateUpdate:', { providerId, update });
    onUpdate({ settings: { ...settings, ...update } });
  }, [onUpdate, settings, providerId]);

  // Memoize enable/disable handler
  const handleEnableChange = useCallback((enabled: boolean) => {
    console.log('[LLMProviderSettings] handleEnableChange:', { providerId, enabled, currentSettings: settings });
    onUpdate({ enabled });
  }, [onUpdate, settings, providerId]);

  // Sync with settings changes
  useEffect(() => {
    console.log('[LLMProviderSettings] Settings updated:', { providerId, enabled: settings.enabled });
    setExpanded(settings.enabled);
  }, [settings.enabled, providerId]);

  // Memoize provider-specific settings renderers
  const renderAnthropicSettings = useMemo(() => {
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
          value={formState.apiKey}
          onChangeText={value => handleLocalChange('apiKey', value)}
          onBlur={() => handleSettingsUpdate({ apiKey: formState.apiKey })}
          secureTextEntry
          style={styles.input}
          placeholder={t('providers.anthropic.apiKey')}
        />
        <TextInput
          label={t('providers.anthropic.email')}
          value={formState.email}
          onChangeText={value => handleLocalChange('email', value)}
          onBlur={() => handleSettingsUpdate({ email: formState.email })}
          style={styles.input}
          placeholder={t('providers.anthropic.email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <View style={styles.modelSection}>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('providers.anthropic.modelDescription')}
          </Text>
          {validModels.map(modelName => (
            <List.Item
              key={modelName}
              title={modelName}
              onPress={() => handleImmediateUpdate({ llmName: modelName })}
              left={props => (
                <List.Icon
                  {...props}
                  icon={settings.llmName === modelName ? 'radiobox-marked' : 'radiobox-blank'}
                />
              )}
            />
          ))}
        </View>
      </View>
    );
  }, [t, theme, settings.type, settings.llmName, formState, handleLocalChange, handleSettingsUpdate, handleImmediateUpdate]);

  const renderHuggingFaceSettings = useMemo(() => {
    if (settings.type !== 'huggingface') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.huggingface.apiKey')}
          value={formState.apiKey}
          onChangeText={value => handleLocalChange('apiKey', value)}
          onBlur={() => handleSettingsUpdate({ apiKey: formState.apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.huggingface.endpoint')}
          value={formState.endpoint}
          onChangeText={value => handleLocalChange('endpoint', value)}
          onBlur={() => handleSettingsUpdate({ endpoint: formState.endpoint })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.huggingface.model')}
          value={formState.llmName}
          onChangeText={value => handleLocalChange('llmName', value)}
          onBlur={() => handleSettingsUpdate({ llmName: formState.llmName })}
          style={styles.input}
        />
      </View>
    );
  }, [t, settings.type, formState, handleLocalChange, handleSettingsUpdate]);

  const renderOpenAISettings = useMemo(() => {
    if (settings.type !== 'openai') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.openai.apiKey')}
          value={formState.apiKey}
          onChangeText={value => handleLocalChange('apiKey', value)}
          onBlur={() => handleSettingsUpdate({ apiKey: formState.apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.openai.organization')}
          value={formState.organization}
          onChangeText={value => handleLocalChange('organization', value)}
          onBlur={() => handleSettingsUpdate({ organization: formState.organization })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.openai.model')}
          value={formState.llmName}
          onChangeText={value => handleLocalChange('llmName', value)}
          onBlur={() => handleSettingsUpdate({ llmName: formState.llmName })}
          style={styles.input}
        />
      </View>
    );
  }, [t, settings.type, formState, handleLocalChange, handleSettingsUpdate]);

  const renderCloudSettings = useMemo(() => {
    if (settings.type !== 'cloud') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.cloud.apiKey')}
          value={formState.apiKey}
          onChangeText={value => handleLocalChange('apiKey', value)}
          onBlur={() => handleSettingsUpdate({ apiKey: formState.apiKey })}
          secureTextEntry
          style={styles.input}
        />
        <TextInput
          label={t('providers.cloud.endpoint')}
          value={formState.endpoint}
          onChangeText={value => handleLocalChange('endpoint', value)}
          onBlur={() => handleSettingsUpdate({ endpoint: formState.endpoint })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.cloud.model')}
          value={formState.llmName}
          onChangeText={value => handleLocalChange('llmName', value)}
          onBlur={() => handleSettingsUpdate({ llmName: formState.llmName })}
          style={styles.input}
        />
      </View>
    );
  }, [t, settings.type, formState, handleLocalChange, handleSettingsUpdate]);

  const renderLocalSettings = useMemo(() => {
    if (settings.type !== 'local') return null;
    return (
      <View style={styles.section}>
        <TextInput
          label={t('providers.local.modelPath')}
          value={formState.modelPath}
          onChangeText={value => handleLocalChange('modelPath', value)}
          onBlur={() => handleSettingsUpdate({ modelPath: formState.modelPath })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.name')}
          value={formState.name}
          onChangeText={value => handleLocalChange('name', value)}
          onBlur={() => handleSettingsUpdate({ name: formState.name })}
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.threads')}
          value={formState.threads || ''}
          onChangeText={value => handleLocalChange('threads', value)}
          onBlur={() => formState.threads && handleSettingsUpdate({ threads: parseInt(formState.threads, 10) })}
          keyboardType="numeric"
          style={styles.input}
        />
        <TextInput
          label={t('providers.local.batchSize')}
          value={formState.batchSize || ''}
          onChangeText={value => handleLocalChange('batchSize', value)}
          onBlur={() => formState.batchSize && handleSettingsUpdate({ batchSize: parseInt(formState.batchSize, 10) })}
          keyboardType="numeric"
          style={styles.input}
        />
      </View>
    );
  }, [t, settings.type, formState, handleLocalChange, handleSettingsUpdate]);

  const renderCommonSettings = useMemo(() => (
    <View style={styles.section}>
      <TextInput
        label={t('models.parameters.temperature')}
        value={formState.temperature}
        onChangeText={value => handleLocalChange('temperature', value)}
        onBlur={() => handleSettingsUpdate({ temperature: parseFloat(formState.temperature) })}
        keyboardType="numeric"
        style={styles.input}
      />
      <TextInput
        label={t('models.parameters.maxTokens')}
        value={formState.maxTokens}
        onChangeText={value => handleLocalChange('maxTokens', value)}
        onBlur={() => handleSettingsUpdate({ maxTokens: parseInt(formState.maxTokens, 10) })}
        keyboardType="numeric"
        style={styles.input}
      />
    </View>
  ), [t, formState, handleLocalChange, handleSettingsUpdate]);

  // Memoize header content
  const renderHeader = useMemo(() => (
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
            onValueChange={handleEnableChange}
          />
          <IconButton
            icon={expanded ? 'chevron-up' : 'chevron-down'}
            onPress={() => setExpanded(!expanded)}
          />
        </View>
      </View>
    </TouchableOpacity>
  ), [expanded, theme, t, providerId, settings.enabled, handleEnableChange]);

  return (
    <Surface style={[styles.container]} elevation={1}>
      <View style={[styles.containerInner, { backgroundColor: theme.colors.elevation.level1 }]}>
        {renderHeader}

        {error && (
          <HelperText type="error" visible={!!error}>
            {error}
          </HelperText>
        )}

        {expanded && (
          <>
            <Divider style={styles.divider} />
            <View style={styles.content}>
              {renderCommonSettings}
              {settings.type === 'anthropic' && renderAnthropicSettings}
              {settings.type === 'huggingface' && renderHuggingFaceSettings}
              {settings.type === 'openai' && renderOpenAISettings}
              {settings.type === 'cloud' && renderCloudSettings}
              {settings.type === 'local' && renderLocalSettings}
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
};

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
    marginBottom: 16
  },
  modelSection: {
    marginTop: 8,
    gap: 4,
  },
  input: {
    backgroundColor: 'transparent',
    marginBottom: 8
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
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 8
  }
});

export default LLMProviderSettings; 