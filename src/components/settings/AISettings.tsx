import React from 'react';
import { View, StyleSheet, Share, Alert } from 'react-native';
import { List, Switch, TextInput, Portal, Dialog, ActivityIndicator, HelperText, IconButton, Button, Divider, Surface } from 'react-native-paper';
import type { AIProviderConfig, AISummaryConfig } from '../../types/ai';
import { AIProviderSettings } from './AIProviderSettings';
import { exportSettings, importSettings } from '../../utils/validation';
import { useTranslation } from 'react-i18next';

interface AISettingsProps {
  providerConfigs: Record<string, AIProviderConfig>;
  summaryConfig: AISummaryConfig;
  onUpdateProvider: (providerId: string, config: Partial<AIProviderConfig>) => Promise<void>;
  onUpdateSummary: (config: Partial<AISummaryConfig>) => Promise<void>;
  onImportSettings?: (settings: { 
    providerConfigs: Record<string, AIProviderConfig>;
    summaryConfig: AISummaryConfig;
  }) => Promise<void>;
}

export function AISettings({ 
  providerConfigs, 
  summaryConfig, 
  onUpdateProvider, 
  onUpdateSummary,
  onImportSettings
}: AISettingsProps) {
  const { t } = useTranslation('settings');
  const [expandedProvider, setExpandedProvider] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [importDialogVisible, setImportDialogVisible] = React.useState(false);
  const [importText, setImportText] = React.useState('');

  const handleUpdateProvider = async (
    providerId: string, 
    config: Partial<AIProviderConfig>
  ) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdateProvider(providerId, config);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('providerSettings.error.updateFailed'));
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
      setError(err instanceof Error ? err.message : t('summarySettings.error.updateFailed'));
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
        title: t('exportData.title')
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('exportData.error.failed'));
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
      setError(err instanceof Error ? err.message : t('importData.error.failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {loading && (
        <View style={styles.loading} />
      )}
      
      {error && (
        <HelperText type="error" style={styles.error}>
          {error}
        </HelperText>
      )}

      {/* AI Providers */}
      {Object.values(providerConfigs).map(config => (
        <Surface key={config.id} style={styles.surface}>
          <List.Item
            title={config.name}
            description={t('settings.aiProviders.configure')}
            onPress={() => setExpandedProvider(expandedProvider === config.id ? null : config.id)}
            right={() => (
              <Switch
                value={config.enabled}
                onValueChange={enabled => handleUpdateProvider(config.id, { enabled })}
                disabled={loading}
              />
            )}
          />
          {expandedProvider === config.id && (
            <>
              <Divider />
              <AIProviderSettings
                config={config}
                onUpdate={updatedConfig => handleUpdateProvider(config.id, updatedConfig)}
              />
            </>
          )}
        </Surface>
      ))}

      {/* Summary Settings */}
      <Surface style={[styles.surface, styles.summarySection]}>
        <List.Item
          title={t('settings.summarySettings.title')}
          description={t('settings.summarySettings.description')}
          right={() => (
            <Switch
              value={summaryConfig.enabled}
              onValueChange={enabled => handleUpdateSummary({ enabled })}
              disabled={loading}
            />
          )}
        />
        {summaryConfig.enabled && (
          <>
            <Divider />
            <List.Item
              title={t('settings.summarySettings.maxTokens.title')}
              description={t('settings.summarySettings.maxTokens.description')}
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
                  style={styles.numberInput}
                  disabled={loading}
                />
              )}
            />
            <List.Item
              title={t('settings.summarySettings.temperature.title')}
              description={t('settings.summarySettings.temperature.description')}
              right={() => (
                <TextInput
                  mode="outlined"
                  value={String(summaryConfig.temperature)}
                  onChangeText={text => {
                    const temp = parseFloat(text);
                    if (!isNaN(temp) && temp >= 0 && temp <= 1) {
                      handleUpdateSummary({ temperature: temp });
                    }
                  }}
                  keyboardType="decimal-pad"
                  style={styles.numberInput}
                  disabled={loading}
                />
              )}
            />
            <List.Item
              title={t('settings.summarySettings.topP.title')}
              description={t('settings.summarySettings.topP.description')}
              right={() => (
                <TextInput
                  value={String(summaryConfig.topP)}
                  onChangeText={text => {
                    const topP = parseFloat(text);
                    if (!isNaN(topP) && topP >= 0 && topP <= 1) {
                      handleUpdateSummary({ topP });
                    }
                  }}
                  keyboardType="decimal-pad"
                  style={styles.numberInput}
                  disabled={loading}
                />
              )}
            />
            <List.Item
              title={t('settings.summarySettings.frequencyPenalty.title')}
              description={t('settings.summarySettings.frequencyPenalty.description')}
              right={() => (
                <TextInput
                  value={String(summaryConfig.frequencyPenalty)}
                  onChangeText={text => {
                    const penalty = parseFloat(text);
                    if (!isNaN(penalty) && penalty >= -2 && penalty <= 2) {
                      handleUpdateSummary({ frequencyPenalty: penalty });
                    }
                  }}
                  keyboardType="decimal-pad"
                  style={styles.numberInput}
                  disabled={loading}
                />
              )}
            />
            <List.Item
              title={t('settings.summarySettings.presencePenalty.title')}
              description={t('settings.summarySettings.presencePenalty.description')}
              right={() => (
                <TextInput
                  value={String(summaryConfig.presencePenalty)}
                  onChangeText={text => {
                    const penalty = parseFloat(text);
                    if (!isNaN(penalty) && penalty >= -2 && penalty <= 2) {
                      handleUpdateSummary({ presencePenalty: penalty });
                    }
                  }}
                  keyboardType="decimal-pad"
                  style={styles.numberInput}
                  disabled={loading}
                />
              )}
            />
          </>
        )}
      </Surface>

      <Portal>
        <Dialog visible={importDialogVisible} onDismiss={() => setImportDialogVisible(false)}>
          <Dialog.Title>{t('settings.importData.title')}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              value={importText}
              onChangeText={setImportText}
              multiline
              numberOfLines={4}
              style={styles.importInput}
              placeholder={t('settings.importData.placeholder')}
              disabled={loading}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setImportDialogVisible(false)} disabled={loading}>
              {t('common.cancel')}
            </Button>
            <Button onPress={handleImport} disabled={loading || !importText.trim()}>
              {t('common.confirm')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    zIndex: 1,
  },
  error: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  surface: {
    marginBottom: 8,
    borderRadius: 12,
    overflow: 'hidden',
  },
  summarySection: {
    marginTop: 16,
  },
  numberInput: {
    width: 100,
    height: 40,
    marginLeft: 8,
  },
  importInput: {
    marginTop: 8,
  },
}); 