import React from 'react';
import { View, StyleSheet, Share, Alert } from 'react-native';
import { List, Switch, TextInput, Portal, Dialog, ActivityIndicator, HelperText, IconButton, Button } from 'react-native-paper';
import type { AIProviderConfig, AISummaryConfig } from '../../types/ai';
import { AIProviderSettings } from './AIProviderSettings';
import { exportSettings, importSettings } from '../../utils/validation';
import { useFullmoonModel } from '@src/hooks/ai/useFullmoonModel';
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
  const [selectedProvider, setSelectedProvider] = React.useState<string>();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [importDialogVisible, setImportDialogVisible] = React.useState(false);
  const [importText, setImportText] = React.useState('');

  const {
    isSupported
  } = useFullmoonModel({
    onError: (error) => {
      Alert.alert(t('error'), error.message);
    }
  });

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
        <ActivityIndicator style={styles.loading} />
      )}
      
      {error && (
        <HelperText type="error" style={styles.error}>
          {error}
        </HelperText>
      )}

      <List.Section>
        <View style={styles.header}>
          <List.Subheader>{t('settings.aiProviders.title')}</List.Subheader>
          <View style={styles.headerButtons}>
            <IconButton
              icon="export"
              onPress={handleExport}
              disabled={loading}
            />
            {onImportSettings && (
              <IconButton
                icon="import"
                onPress={() => setImportDialogVisible(true)}
                disabled={loading}
              />
            )}
          </View>
        </View>
        {Object.values(providerConfigs).map(config => (
          <List.Item
            key={config.id}
            title={config.name}
            description={config.id === 'local' && isSupported ? t('settings.aiProviders.local.supported') : t('settings.aiProviders.local.configure')}
            onPress={() => setSelectedProvider(config.id)}
            right={() => (
              <Switch
                value={config.enabled}
                onValueChange={enabled => handleUpdateProvider(config.id, { enabled })}
                disabled={loading || (config.id === 'local' && !isSupported)}
              />
            )}
          />
        ))}
      </List.Section>

      <List.Section>
        <List.Subheader>{t('settings.summarySettings.title')}</List.Subheader>
        <List.Item
          title={t('settings.summarySettings.enable')}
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
            <List.Item
              title={t('settings.summarySettings.maxTokens.title')}
              description={t('settings.summarySettings.maxTokens.description')}
              right={() => (
                <TextInput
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
      </List.Section>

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

      <Portal>
        <Dialog visible={!!selectedProvider} onDismiss={() => setSelectedProvider(undefined)}>
          <Dialog.Title>{t('settings.providerSettings.title')}</Dialog.Title>
          <Dialog.Content>
            {selectedProvider && (
              <AIProviderSettings
                config={providerConfigs[selectedProvider]}
                onUpdate={config => handleUpdateProvider(selectedProvider, config)}
              />
            )}
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setSelectedProvider(undefined)}>
              {t('common.close')}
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    zIndex: 1,
  },
  error: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 8,
  },
  headerButtons: {
    flexDirection: 'row',
  },
  numberInput: {
    width: 80,
    height: 40,
    marginLeft: 8,
  },
  importInput: {
    marginTop: 8,
  },
}); 