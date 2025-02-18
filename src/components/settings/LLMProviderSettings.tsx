import React, { useCallback, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { TextInput, HelperText, Surface, Text, List, Button, Divider, IconButton, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm';

interface LLMProviderSettingsProps {
  providerId: LLMSettings['type'];
  settings: LLMSettings;
  onUpdate: (update: EnableProviderUpdate | UpdateProviderSettingsCommand) => void;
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
  const { t } = useTranslation('llm');
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  const handleEnableChange = useCallback((enabled: boolean) => {
    onUpdate({ enabled });
  }, [onUpdate]);

  const handleSettingsUpdate = useCallback((update: Partial<LLMSettings>) => {
    onUpdate({ settings: update });
  }, [onUpdate]);

  const renderAnthropicSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.anthropic.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.anthropic.email')}
        value={settings.email}
        onChangeText={(value) => handleSettingsUpdate({ email: value })}
        mode="outlined"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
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

  const renderOpenAISettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.openai.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.openai.organization')}
        value={settings.organization}
        onChangeText={(value) => handleSettingsUpdate({ organization: value })}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.openai.model')}
        value={settings.llmName}
        onChangeText={(value) => handleSettingsUpdate({ llmName: value })}
        mode="outlined"
        style={styles.input}
      />
    </View>
  );

  const renderCloudSettings = () => (
    <View style={styles.section}>
      <TextInput
        label={t('providers.cloud.apiKey')}
        value={settings.apiKey}
        onChangeText={(value) => handleSettingsUpdate({ apiKey: value })}
        secureTextEntry
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.cloud.endpoint')}
        value={settings.endpoint}
        onChangeText={(value) => handleSettingsUpdate({ endpoint: value })}
        mode="outlined"
        style={styles.input}
      />
      <TextInput
        label={t('providers.cloud.model')}
        value={settings.llmName}
        onChangeText={(value) => handleSettingsUpdate({ llmName: value })}
        mode="outlined"
        style={styles.input}
      />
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
        label={t('providers.local.model')}
        value={settings.llmName}
        onChangeText={(value) => handleSettingsUpdate({ llmName: value })}
        mode="outlined"
        style={styles.input}
      />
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

  const renderCommonSettings = () => (
    <View style={styles.section}>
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
              <IconButton
                icon={settings.enabled ? 'check-circle' : 'circle-outline'}
                onPress={() => handleEnableChange(!settings.enabled)}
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
              {renderCommonSettings()}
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