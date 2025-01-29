import React from 'react';
import { View } from 'react-native';
import { List, Switch, TextInput, HelperText, ActivityIndicator, Divider } from 'react-native-paper';
import type { AIProviderConfig, LocalAISettings, CloudAISettings } from '../../types/ai.js';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@src/providers/app/AppTheme';

// Add type guards
const isLocalSettings = (settings: LocalAISettings | CloudAISettings): settings is LocalAISettings => {
  return 'modelPath' in settings && 'threads' in settings && 'batchSize' in settings;
};

const isCloudSettings = (settings: LocalAISettings | CloudAISettings): settings is CloudAISettings => {
  return 'endpoint' in settings && 'apiKey' in settings && 'maxTokens' in settings;
};

interface AIProviderSettingsProps {
  config: AIProviderConfig;
  onUpdate: (update: Partial<AIProviderConfig>) => Promise<void>;
}

export function AIProviderSettings({ config, onUpdate }: AIProviderSettingsProps) {
  const { t } = useTranslation('settings');
  const { theme, styles } = useTheme();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const handleUpdate = async (update: Partial<AIProviderConfig>) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdate(update);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.ai.providers.error.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  if (!theme) {
    return null;
  }

  // Local AI Settings
  if (config.id === 'local') {
    const settings = config.settings as LocalAISettings;
    return (
      <>
        {loading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        )}
        {error && <HelperText type="error" style={styles.error}>{error}</HelperText>}

        <List.Item
          title={t('settings.ai.providers.local.title')}
          description={t('settings.ai.providers.local.description')}
          style={styles.settingsItem}
          right={() => (
            <Switch
              value={config.enabled}
              onValueChange={enabled => handleUpdate({ enabled })}
              disabled={loading}
              color={theme.colors.primary}
            />
          )}
        />

        {config.enabled && (
          <>
            <Divider style={styles.settingsDivider} />
            <List.Item
              title={t('settings.ai.providers.local.threads.title')}
              description={t('settings.ai.providers.local.threads.description')}
              style={[styles.settingsItem, styles.settingsItemLast]}
              right={() => (
                <TextInput
                  mode="outlined"
                  value={String(settings.threads)}
                  onChangeText={text => {
                    const threads = parseInt(text, 10);
                    if (!isNaN(threads)) {
                      handleUpdate({ 
                        settings: { ...settings, threads } 
                      });
                    }
                  }}
                  keyboardType="number-pad"
                  style={{ width: 80 }}
                  disabled={loading}
                />
              )}
            />
          </>
        )}
      </>
    );
  }

  // Cloud AI Settings
  if (config.id === 'cloud') {
    const settings = config.settings as CloudAISettings;
    return (
      <>
        {loading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        )}
        {error && <HelperText type="error" style={styles.error}>{error}</HelperText>}

        <List.Item
          title={t('settings.ai.providers.cloud.title')}
          description={t('settings.ai.providers.cloud.description')}
          style={styles.settingsItem}
          right={() => (
            <Switch
              value={config.enabled}
              onValueChange={enabled => handleUpdate({ enabled })}
              disabled={loading}
              color={theme.colors.primary}
            />
          )}
        />

        {config.enabled && (
          <>
            <Divider style={styles.settingsDivider} />
            <List.Item
              title={t('settings.ai.providers.cloud.apiKey.title')}
              description={t('settings.ai.providers.cloud.apiKey.description')}
              style={styles.settingsItem}
              right={() => (
                <TextInput
                  mode="outlined"
                  value={settings.apiKey}
                  onChangeText={text => {
                    handleUpdate({ 
                      settings: { ...settings, apiKey: text } 
                    });
                  }}
                  style={{ width: 200 }}
                  secureTextEntry
                  disabled={loading}
                />
              )}
            />
            <List.Item
              title={t('settings.ai.providers.cloud.maxTokens.title')}
              description={t('settings.ai.providers.cloud.maxTokens.description')}
              style={[styles.settingsItem, styles.settingsItemLast]}
              right={() => (
                <TextInput
                  mode="outlined"
                  value={String(settings.maxTokens)}
                  onChangeText={text => {
                    const maxTokens = parseInt(text, 10);
                    if (!isNaN(maxTokens)) {
                      handleUpdate({ 
                        settings: { ...settings, maxTokens } 
                      });
                    }
                  }}
                  keyboardType="number-pad"
                  style={{ width: 80 }}
                  disabled={loading}
                />
              )}
            />
          </>
        )}
      </>
    );
  }

  return null;
} 