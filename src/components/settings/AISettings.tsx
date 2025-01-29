import React, { useState } from 'react';
import { View, Share } from 'react-native';
import { List, Switch, TextInput, Portal, Dialog, ActivityIndicator, HelperText, IconButton, Divider, Text } from 'react-native-paper';
import type { AIProviderConfig, AISummaryConfig } from '../../types/ai';
import { AIProviderSettings } from './AIProviderSettings';
import { exportSettings, importSettings } from '../../utils/validation';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@src/providers/app/AppTheme';

interface AISettingsProps {
  providerConfigs?: Record<string, AIProviderConfig>;
  summaryConfig?: AISummaryConfig;
  onUpdateProvider: (providerId: string, config: Partial<AIProviderConfig>) => Promise<void>;
  onUpdateSummary: (config: Partial<AISummaryConfig>) => Promise<void>;
  onImportSettings?: (settings: { 
    providerConfigs: Record<string, AIProviderConfig>;
    summaryConfig: AISummaryConfig;
  }) => Promise<void>;
}

// Default configurations
const defaultProviderConfigs: Record<string, AIProviderConfig> = {
  local: {
    $type$: 'AIProviderConfig',
    id: 'local',
    name: 'Local AI',
    enabled: false,
    settings: {
      modelBlobHash: '',
      modelName: '',
      architecture: '',
      threads: 4,
      batchSize: 512,
      temperature: 0.7,
      nGpuLayers: 0
    },
    lastUpdated: Date.now(),
    rule: []
  },
  cloud: {
    $type$: 'AIProviderConfig',
    id: 'cloud',
    name: 'Cloud AI',
    enabled: false,
    settings: {
      endpoint: '',
      apiKey: '',
      maxTokens: 2048,
      temperature: 0.7
    },
    lastUpdated: Date.now(),
    rule: []
  }
};

const defaultSummaryConfig: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
};

export function AISettings({ 
  providerConfigs = defaultProviderConfigs, 
  summaryConfig = defaultSummaryConfig, 
  onUpdateProvider, 
  onUpdateSummary,
  onImportSettings
}: AISettingsProps) {
  const { t } = useTranslation('settings');
  const { theme, styles } = useTheme();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [importDialogVisible, setImportDialogVisible] = useState(false);
  const [importText, setImportText] = useState('');

  const handleUpdateProvider = async (providerId: string, config: Partial<AIProviderConfig>) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdateProvider(providerId, config);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.ai.providers.error.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateSummary = async (config: Partial<AISummaryConfig>) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdateSummary(config);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.summarySettings.error.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      setLoading(true);
      setError(undefined);
      const json = exportSettings(providerConfigs, summaryConfig);
      await Share.share({
        message: json,
        title: t('settings.dataManagement.export.title')
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.dataManagement.export.error.failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!onImportSettings) return;

    try {
      setLoading(true);
      setError(undefined);
      const settings = importSettings(importText);
      await onImportSettings(settings);
      setImportDialogVisible(false);
      setImportText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.dataManagement.import.error.failed'));
    } finally {
      setLoading(false);
    }
  };

  if (!theme) {
    return null;
  }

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

      {/* AI Providers */}
      <View style={styles.settingsSection}>
        <AIProviderSettings
          config={providerConfigs.local}
          onUpdate={config => handleUpdateProvider('local', config)}
        />
      </View>

      <View style={styles.settingsSection}>
        <AIProviderSettings
          config={providerConfigs.cloud}
          onUpdate={config => handleUpdateProvider('cloud', config)}
        />
      </View>

      {/* Summary Settings */}
      {summaryConfig && (
        <>
          <Text variant="bodySmall" style={styles.settingsSectionTitle}>
            {t('settings.summarySettings.title')}
          </Text>
          <View style={styles.settingsSection}>
            <List.Item
              title={t('settings.summarySettings.title')}
              description={t('settings.summarySettings.description')}
              style={styles.settingsItem}
              right={() => (
                <Switch
                  value={summaryConfig.enabled}
                  onValueChange={enabled => handleUpdateSummary({ enabled })}
                  disabled={loading}
                  color={theme.colors.primary}
                />
              )}
            />
            {summaryConfig.enabled && (
              <>
                <Divider style={styles.settingsDivider} />
                <List.Item
                  title={t('settings.summarySettings.maxTokens.title')}
                  description={t('settings.summarySettings.maxTokens.description')}
                  style={styles.settingsItem}
                  right={() => (
                    <TextInput
                      mode="outlined"
                      value={String(summaryConfig.maxTokens)}
                      onChangeText={text => {
                        const maxTokens = parseInt(text, 10);
                        if (!isNaN(maxTokens)) {
                          handleUpdateSummary({ maxTokens });
                        }
                      }}
                      keyboardType="number-pad"
                      style={{ width: 80 }}
                      disabled={loading}
                    />
                  )}
                />
                <Divider style={styles.settingsDivider} />
                <List.Item
                  title={t('settings.summarySettings.temperature.title')}
                  description={t('settings.summarySettings.temperature.description')}
                  style={styles.settingsItem}
                  right={() => (
                    <TextInput
                      mode="outlined"
                      value={String(summaryConfig.temperature)}
                      onChangeText={text => {
                        const temperature = parseFloat(text);
                        if (!isNaN(temperature)) {
                          handleUpdateSummary({ temperature });
                        }
                      }}
                      keyboardType="decimal-pad"
                      style={{ width: 80 }}
                      disabled={loading}
                    />
                  )}
                />
                <Divider style={styles.settingsDivider} />
                <List.Item
                  title={t('settings.summarySettings.topP.title')}
                  description={t('settings.summarySettings.topP.description')}
                  style={[styles.settingsItem, styles.settingsItemLast]}
                  right={() => (
                    <TextInput
                      mode="outlined"
                      value={String(summaryConfig.topP)}
                      onChangeText={text => {
                        const topP = parseFloat(text);
                        if (!isNaN(topP)) {
                          handleUpdateSummary({ topP });
                        }
                      }}
                      keyboardType="decimal-pad"
                      style={{ width: 80 }}
                      disabled={loading}
                    />
                  )}
                />
              </>
            )}
          </View>
        </>
      )}

      {/* Data Management */}
      <Text variant="bodySmall" style={styles.settingsSectionTitle}>
        {t('settings.dataManagement.title')}
      </Text>
      <View style={styles.settingsSection}>
        <List.Item
          title={t('settings.dataManagement.export.title')}
          description={t('settings.dataManagement.export.description')}
          style={styles.settingsItem}
          right={() => (
            <IconButton
              icon="share"
              iconColor={theme.colors.primary}
              onPress={handleExport}
              disabled={loading}
            />
          )}
        />
        {onImportSettings && (
          <>
            <Divider style={styles.settingsDivider} />
            <List.Item
              title={t('settings.dataManagement.import.title')}
              description={t('settings.dataManagement.import.description')}
              style={[styles.settingsItem, styles.settingsItemLast]}
              right={() => (
                <IconButton
                  icon="download"
                  iconColor={theme.colors.primary}
                  onPress={() => setImportDialogVisible(true)}
                  disabled={loading}
                />
              )}
            />
          </>
        )}
      </View>

      {/* Import Dialog */}
      <Portal>
        <Dialog visible={importDialogVisible} onDismiss={() => setImportDialogVisible(false)}>
          <Dialog.Title>{t('settings.dataManagement.import.title')}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              mode="outlined"
              value={importText}
              onChangeText={setImportText}
              multiline
              numberOfLines={4}
              placeholder={t('settings.dataManagement.import.placeholder')}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <IconButton
              icon="close"
              iconColor={theme.colors.error}
              onPress={() => setImportDialogVisible(false)}
            />
            <IconButton
              icon="check"
              iconColor={theme.colors.primary}
              onPress={handleImport}
              disabled={!importText.trim()}
            />
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
} 