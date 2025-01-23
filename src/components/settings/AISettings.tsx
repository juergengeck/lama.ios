import React from 'react';
import { View, StyleSheet, Share } from 'react-native';
import { List, Switch, Text, TextInput, SegmentedButtons, Portal, Dialog, ActivityIndicator, HelperText, IconButton } from 'react-native-paper';
import type { AIProviderConfig, AISummaryConfig } from '../../types/ai.js';
import { AIProviderSettings } from './AIProviderSettings.js';
import { exportSettings, importSettings } from '../../utils/validation.js';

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
  const [selectedProvider, setSelectedProvider] = React.useState<string>();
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
      setError(err instanceof Error ? err.message : 'Failed to update provider settings');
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
      setError(err instanceof Error ? err.message : 'Failed to update summary settings');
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
        title: 'AI Settings Export'
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export settings');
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
      setError(err instanceof Error ? err.message : 'Failed to import settings');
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
          <List.Subheader>AI Providers</List.Subheader>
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
            description="Tap to configure"
            onPress={() => setSelectedProvider(config.id)}
            right={() => (
              <Switch
                value={config.enabled}
                onValueChange={enabled => handleUpdateProvider(config.id, { enabled })}
                disabled={loading}
              />
            )}
          />
        ))}
      </List.Section>

      <List.Section>
        <List.Subheader>Summary Settings</List.Subheader>
        <List.Item
          title="Enable Summaries"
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
              title="Max Tokens"
              description="Maximum number of tokens in response"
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
              title="Temperature"
              description="Controls randomness (0-1)"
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
              title="Top P"
              description="Nucleus sampling threshold (0-1)"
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
              title="Frequency Penalty"
              description="Penalize frequent tokens (-2 to 2)"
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
              title="Presence Penalty"
              description="Penalize token presence (-2 to 2)"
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
        <Dialog
          visible={!!selectedProvider}
          onDismiss={() => setSelectedProvider(undefined)}
        >
          <Dialog.Title>Provider Settings</Dialog.Title>
          <Dialog.Content>
            {selectedProvider && providerConfigs[selectedProvider] && (
              <AIProviderSettings
                config={providerConfigs[selectedProvider]}
                onUpdate={config => handleUpdateProvider(selectedProvider, config)}
              />
            )}
          </Dialog.Content>
        </Dialog>

        <Dialog
          visible={importDialogVisible}
          onDismiss={() => {
            setImportDialogVisible(false);
            setImportText('');
            setError(undefined);
          }}
        >
          <Dialog.Title>Import Settings</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label="Settings JSON"
              value={importText}
              onChangeText={setImportText}
              multiline
              numberOfLines={4}
              style={styles.importInput}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <IconButton
              icon="close"
              onPress={() => {
                setImportDialogVisible(false);
                setImportText('');
                setError(undefined);
              }}
            />
            <IconButton
              icon="check"
              onPress={handleImport}
              disabled={!importText.trim()}
            />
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
    textAlign: 'center',
  },
  styleSelector: {
    padding: 16,
    gap: 8,
  },
  loading: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  error: {
    marginHorizontal: 16,
  },
  importInput: {
    marginVertical: 8,
  },
}); 