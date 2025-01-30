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
  const { theme, styles: baseStyles } = useTheme();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const styles = React.useMemo(() => ({
    ...baseStyles,
    numberInput: {
      width: 80,
      textAlign: 'right' as const,
      backgroundColor: theme?.colors.background
    }
  }), [baseStyles, theme]);

  const handleUpdate = async (update: Partial<AIProviderConfig>) => {
    console.log('[AIProviderSettings] Handling update:', { providerId: config.id, update });
    try {
      setLoading(true);
      setError(undefined);
      await onUpdate(update);
      console.log('[AIProviderSettings] Update successful');
    } catch (err) {
      console.error('[AIProviderSettings] Update failed:', err);
      setError(err instanceof Error ? err.message : t('settings.ai.providers.error.updateFailed'));
      // Reset switch state on error if this was an enable/disable attempt
      if ('enabled' in update) {
        onUpdate({ enabled: !update.enabled }).catch(console.error);
      }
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
    console.log('[AIProviderSettings] Rendering Local AI settings:', { enabled: config.enabled, settings });
    
    const hasModelConfigured = settings.modelPath && settings.modelPath.length > 0;
    const switchDisabled = loading || (config.enabled === false && !hasModelConfigured);
    
    return (
      <>
        {loading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        )}
        {error && (
          <HelperText type="error" style={styles.error}>
            {error}
          </HelperText>
        )}

        <List.Item
          title={t('settings.ai.providers.local.title')}
          description={error || (!hasModelConfigured ? t('settings.ai.providers.local.noModel') : t('settings.ai.providers.local.description'))}
          style={styles.settingsItem}
          right={() => (
            <Switch
              value={config.enabled}
              onValueChange={enabled => {
                console.log('[AIProviderSettings] Switch toggled:', { enabled });
                handleUpdate({ enabled });
              }}
              disabled={switchDisabled}
              color={theme.colors.primary}
            />
          )}
        />
        
        {hasModelConfigured && (
          <List.Item
            title={t('settings.ai.providers.local.model')}
            description={settings.modelName || settings.modelPath}
            style={styles.settingsItem}
          />
        )}
        
        {config.enabled && (
          <>
            <List.Item
              title={t('settings.ai.providers.local.threads')}
              description={t('settings.ai.providers.local.threadsDescription')}
              style={styles.settingsItem}
              right={() => (
                <TextInput
                  value={settings.threads.toString()}
                  onChangeText={value => {
                    const threads = parseInt(value, 10);
                    if (!isNaN(threads) && threads > 0) {
                      handleUpdate({
                        settings: {
                          ...settings,
                          threads
                        }
                      });
                    }
                  }}
                  keyboardType="numeric"
                  style={styles.numberInput}
                />
              )}
            />
            
            <List.Item
              title={t('settings.ai.providers.local.temperature')}
              description={t('settings.ai.providers.local.temperatureDescription')}
              style={styles.settingsItem}
              right={() => (
                <TextInput
                  value={settings.temperature.toString()}
                  onChangeText={value => {
                    const temperature = parseFloat(value);
                    if (!isNaN(temperature) && temperature >= 0 && temperature <= 1) {
                      handleUpdate({
                        settings: {
                          ...settings,
                          temperature
                        }
                      });
                    }
                  }}
                  keyboardType="numeric"
                  style={styles.numberInput}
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