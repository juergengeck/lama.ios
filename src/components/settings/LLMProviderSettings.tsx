import React, { useCallback } from 'react';
import { View, Text, TextInput, Switch, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@src/providers/app/AppTheme';
import type { LLMProviderConfig, LocalAISettings, CloudAISettings } from '@src/recipes/AIRecipes';

interface LLMProviderSettingsProps {
  config?: LLMProviderConfig;
  onUpdate: (update: Partial<LLMProviderConfig>) => Promise<void>;
  loading?: boolean;
  error?: string;
}

export function LLMProviderSettings({ config, onUpdate, loading, error }: LLMProviderSettingsProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const handleUpdate = useCallback(async (update: Partial<LLMProviderConfig>) => {
    try {
      await onUpdate(update);
    } catch (error) {
      console.error('[LLMProviderSettings] Failed to update config:', error);
    }
  }, [onUpdate]);

  if (!theme || !config) {
    return null;
  }

  const isLocal = (settings: LocalAISettings | CloudAISettings): settings is LocalAISettings => {
    return 'modelPath' in settings;
  };

  const renderLocalSettings = (settings: LocalAISettings) => (
    <View style={styles.section}>
      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.local.modelPath')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.modelPath}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            modelPath: value
          }
        })}
        placeholder={t('settings.llm.local.modelPathPlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.local.modelName')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.modelName}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            modelName: value
          }
        })}
        placeholder={t('settings.llm.local.modelNamePlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.local.threads')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.threads.toString()}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            threads: parseInt(value) || 1
          }
        })}
        keyboardType="numeric"
        placeholder={t('settings.llm.local.threadsPlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.local.batchSize')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.batchSize.toString()}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            batchSize: parseInt(value) || 512
          }
        })}
        keyboardType="numeric"
        placeholder={t('settings.llm.local.batchSizePlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />
    </View>
  );

  const renderCloudSettings = (settings: CloudAISettings) => (
    <View style={styles.section}>
      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.cloud.endpoint')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.endpoint}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            endpoint: value
          }
        })}
        placeholder={t('settings.llm.cloud.endpointPlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.cloud.apiKey')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.apiKey}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            apiKey: value
          }
        })}
        secureTextEntry
        placeholder={t('settings.llm.cloud.apiKeyPlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.cloud.maxTokens')}</Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
        value={settings.maxTokens.toString()}
        onChangeText={(value) => handleUpdate({
          settings: {
            ...settings,
            maxTokens: parseInt(value) || 2048
          }
        })}
        keyboardType="numeric"
        placeholder={t('settings.llm.cloud.maxTokensPlaceholder')}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.onSurface }]}>{t('settings.llm.title')}</Text>
        <Switch
          value={config.enabled}
          onValueChange={(value) => handleUpdate({ enabled: value })}
          disabled={loading}
        />
      </View>

      {error && (
        <Text style={[styles.error, { color: theme.colors.error }]}>{error}</Text>
      )}

      {isLocal(config.settings) ? renderLocalSettings(config.settings) : renderCloudSettings(config.settings)}

      <View style={styles.section}>
        <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('settings.llm.temperature')}</Text>
        <TextInput
          style={[styles.input, { backgroundColor: theme.colors.surfaceVariant, color: theme.colors.onSurface }]}
          value={config.settings.temperature.toString()}
          onChangeText={(value) => handleUpdate({
            settings: {
              ...config.settings,
              temperature: parseFloat(value) || 0.7
            }
          })}
          keyboardType="numeric"
          placeholder={t('settings.llm.temperaturePlaceholder')}
          placeholderTextColor={theme.colors.onSurfaceVariant}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  section: {
    marginBottom: 16,
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
  },
  input: {
    height: 40,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 8,
  },
  error: {
    marginBottom: 16,
    fontSize: 14,
  },
}); 