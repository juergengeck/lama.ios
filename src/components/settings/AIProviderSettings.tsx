import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { List, Switch, TextInput, HelperText, ActivityIndicator } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@src/providers/app/AppTheme';
import type { AIProviderConfig, LocalAISettings, CloudAISettings, LocalModelConfig, CloudModelConfig } from '../../types/llm';

interface AIProviderSettingsProps {
  config?: AIProviderConfig;
  onUpdate: (update: Partial<AIProviderConfig>) => Promise<void>;
  loading?: boolean;
  error?: string;
}

export function AIProviderSettings({ 
  config, 
  onUpdate,
  loading = false,
  error
}: AIProviderSettingsProps) {
  const { t } = useTranslation('settings');
  const { theme, styles: baseStyles } = useTheme();

  const styles = StyleSheet.create({
    ...baseStyles,
    error: {
      marginHorizontal: 16,
      marginTop: 8,
    },
    settingsItem: {
      paddingVertical: 8,
    },
    numberInput: {
      width: 80,
      textAlign: 'right' as const,
      backgroundColor: theme?.colors.background
    },
    loadingIndicator: {
      marginLeft: 8
    }
  });

  const handleUpdate = useCallback(async (update: Partial<AIProviderConfig>) => {
    if (!config) return;
    console.log('[AIProviderSettings] Handling update:', { providerId: config.id, update });
    await onUpdate(update);
  }, [config, onUpdate]);

  if (!theme || !config) {
    return null;
  }

  // Local AI Settings
  if (config.id === 'local') {
    const settings = config.settings as LocalAISettings;
    const hasModelConfigured = settings.modelPath && settings.modelPath.length > 0;
    const switchDisabled = loading || (config.enabled === false && !hasModelConfigured);
    
    return (
      <>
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
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Switch
                value={config.enabled}
                onValueChange={enabled => {
                  console.log('[AIProviderSettings] Switch toggled:', { enabled });
                  handleUpdate({ enabled });
                }}
                disabled={switchDisabled}
                color={theme.colors.primary}
              />
              {loading && (
                <ActivityIndicator 
                  size="small" 
                  color={theme.colors.primary} 
                  style={styles.loadingIndicator}
                />
              )}
            </View>
          )}
        />
        
        {hasModelConfigured && (
          <>
            <List.Item
              title={t('settings.ai.providers.local.model')}
              description={settings.modelName || settings.modelPath}
              style={styles.settingsItem}
            />
            
            <List.Item
              title={t('settings.ai.providers.local.threads')}
              description={t('settings.ai.providers.local.threadsDescription')}
              style={styles.settingsItem}
              right={() => (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    mode="outlined"
                    value={String(settings.threads)}
                    onChangeText={text => {
                      const threads = parseInt(text) || 4;
                      handleUpdate({
                        settings: {
                          ...settings,
                          threads
                        }
                      });
                    }}
                    keyboardType="numeric"
                    style={styles.numberInput}
                    disabled={loading}
                  />
                  {loading && (
                    <ActivityIndicator 
                      size="small" 
                      color={theme.colors.primary} 
                      style={styles.loadingIndicator}
                    />
                  )}
                </View>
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
        {error && (
          <HelperText type="error" style={styles.error}>
            {error}
          </HelperText>
        )}
        <List.Item
          title={t('settings.ai.providers.cloud.title')}
          description={t('settings.ai.providers.cloud.description')}
          style={styles.settingsItem}
          right={() => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Switch
                value={config.enabled}
                onValueChange={enabled => handleUpdate({ enabled })}
                disabled={loading}
                color={theme.colors.primary}
              />
              {loading && (
                <ActivityIndicator 
                  size="small" 
                  color={theme.colors.primary} 
                  style={styles.loadingIndicator}
                />
              )}
            </View>
          )}
        />

        {config.enabled && (
          <>
            <List.Item
              title={t('settings.ai.providers.cloud.apiKey.title')}
              description={t('settings.ai.providers.cloud.apiKey.description')}
              style={styles.settingsItem}
              right={() => (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    mode="outlined"
                    value={settings.apiKey}
                    onChangeText={text => {
                      handleUpdate({
                        settings: {
                          ...settings,
                          apiKey: text
                        }
                      });
                    }}
                    style={{ width: 200 }}
                    secureTextEntry
                    disabled={loading}
                  />
                  {loading && (
                    <ActivityIndicator 
                      size="small" 
                      color={theme.colors.primary} 
                      style={styles.loadingIndicator}
                    />
                  )}
                </View>
              )}
            />
          </>
        )}
      </>
    );
  }

  return null;
} 