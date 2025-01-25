import React from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { List, TextInput, HelperText, ActivityIndicator, IconButton, Surface, Divider, Portal, Dialog, Text, ProgressBar, Button } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { AIProviderConfig, LocalAISettings, CloudAISettings } from '../../types/ai.js';
import { useFullmoonModel } from '@src/hooks/ai/useFullmoonModel';
import { useTranslation } from 'react-i18next';

// Add type guards
const isLocalSettings = (settings: LocalAISettings | CloudAISettings): settings is LocalAISettings => {
  return 'modelPath' in settings && 'threads' in settings && 'batchSize' in settings;
};

const isCloudSettings = (settings: LocalAISettings | CloudAISettings): settings is CloudAISettings => {
  return 'endpoint' in settings && 'apiKey' in settings && 'maxTokens' in settings;
};

interface AIProviderSettingsProps {
  config: AIProviderConfig;
  onUpdate: (config: Partial<AIProviderConfig>) => Promise<void>;
}

export function AIProviderSettings({ config, onUpdate }: AIProviderSettingsProps) {
  const { t } = useTranslation('settings');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [modelUrl, setModelUrl] = React.useState('');
  const [modelName, setModelName] = React.useState('');
  const [showModelDialog, setShowModelDialog] = React.useState(false);

  const {
    downloading,
    progress,
    isSupported,
    getAvailableModels,
    downloadModel,
    deleteModel,
    getCurrentModel
  } = useFullmoonModel({
    onError: (error) => {
      Alert.alert(t('settings.error'), error.message);
    }
  });

  const [availableModels, setAvailableModels] = React.useState<Array<{ name: string; version: string; size: number; path: string }>>([]);
  const [currentModel, setCurrentModel] = React.useState<{ name: string; version: string; size: number; path: string } | undefined>();

  const handleUpdate = async (update: Partial<AIProviderConfig>) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdate(update);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.providerSettings.error.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadModel = async () => {
    if (!modelUrl || !modelName) {
      Alert.alert(t('settings.error'), t('settings.providerSettings.models.invalidInput'));
      return;
    }

    try {
      setLoading(true);
      await downloadModel(modelUrl, `${modelName}.gguf`);
      const models = await getAvailableModels();
      setAvailableModels(models);
      const current = await getCurrentModel();
      setCurrentModel(current);
      setShowModelDialog(false);
      setModelUrl('');
      setModelName('');
    } catch (error) {
      console.error('Failed to download model:', error);
      Alert.alert(t('settings.error'), t('settings.providerSettings.models.downloadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteModel = async (path: string) => {
    try {
      setLoading(true);
      await deleteModel(path);
      const models = await getAvailableModels();
      setAvailableModels(models);
      const current = await getCurrentModel();
      setCurrentModel(current);
    } catch (error) {
      console.error('Failed to delete model:', error);
      Alert.alert(t('settings.error'), t('settings.providerSettings.models.deleteFailed'));
    } finally {
      setLoading(false);
    }
  };

  const loadModels = async () => {
    try {
      setLoading(true);
      const models = await getAvailableModels();
      setAvailableModels(models);
      const current = await getCurrentModel();
      setCurrentModel(current);
    } catch (error) {
      console.error('Failed to load models:', error);
      Alert.alert(t('settings.error'), t('settings.providerSettings.models.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  // Local AI (Fullmoon) Settings
  if (config.id === 'local') {
    const settings = config.settings as LocalAISettings;
    return (
      <View style={styles.container}>
        {loading && <ActivityIndicator style={styles.loading} />}
        {error && <HelperText type="error">{error}</HelperText>}

        <List.Section>
          <View style={styles.header}>
            <List.Subheader>{t('settings.providerSettings.models.title')}</List.Subheader>
            <View style={styles.headerButtons}>
              <IconButton
                icon="refresh"
                onPress={loadModels}
                disabled={loading}
              />
              <IconButton
                icon="plus"
                onPress={() => setShowModelDialog(true)}
                disabled={loading}
              />
            </View>
          </View>
          <Surface style={styles.surface}>
            {availableModels.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyText}>{t('settings.providerSettings.models.noModels')}</Text>
                <Text style={styles.emptyText}>{t('settings.providerSettings.models.addModel')}</Text>
              </View>
            ) : (
              availableModels.map((model, index) => (
                <React.Fragment key={model.path}>
                  <List.Item
                    title={model.name}
                    description={`v${model.version} - ${(model.size / 1024 / 1024).toFixed(1)} MB`}
                    left={props => <List.Icon {...props} icon="cube" />}
                    right={props => (
                      <View style={styles.modelActions}>
                        {currentModel?.path === model.path && (
                          <MaterialCommunityIcons 
                            name="check-circle" 
                            size={24} 
                            color="green"
                            style={{ marginRight: 8 }}
                          />
                        )}
                        <IconButton
                          {...props}
                          icon="delete"
                          iconColor="red"
                          onPress={() => handleDeleteModel(model.path)}
                        />
                      </View>
                    )}
                  />
                  {index < availableModels.length - 1 && <Divider />}
                </React.Fragment>
              ))
            )}
          </Surface>
          <List.Item
            title={t('settings.providerSettings.settings.threads.title')}
            description={t('settings.providerSettings.settings.threads.description')}
            right={() => (
              <TextInput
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
                style={styles.numberInput}
                disabled={loading}
              />
            )}
          />
          <List.Item
            title={t('settings.providerSettings.settings.batchSize.title')}
            description={t('settings.providerSettings.settings.batchSize.description')}
            right={() => (
              <TextInput
                value={String(settings.batchSize)}
                onChangeText={text => {
                  const batchSize = parseInt(text, 10);
                  if (!isNaN(batchSize)) {
                    handleUpdate({ 
                      settings: { ...settings, batchSize } 
                    });
                  }
                }}
                keyboardType="number-pad"
                style={styles.numberInput}
                disabled={loading}
              />
            )}
          />
          <List.Item
            title={t('settings.providerSettings.settings.temperature.title')}
            description={t('settings.providerSettings.settings.temperature.description')}
            right={() => (
              <TextInput
                value={String(settings.temperature)}
                onChangeText={text => {
                  const temperature = parseFloat(text);
                  if (!isNaN(temperature)) {
                    handleUpdate({ 
                      settings: { ...settings, temperature } 
                    });
                  }
                }}
                keyboardType="decimal-pad"
                style={styles.numberInput}
                disabled={loading}
              />
            )}
          />
        </List.Section>

        <Portal>
          <Dialog
            visible={showModelDialog}
            onDismiss={() => setShowModelDialog(false)}
          >
            <Dialog.Title>{t('settings.providerSettings.models.addModel')}</Dialog.Title>
            <Dialog.Content>
              <TextInput
                label={t('settings.providerSettings.models.modelUrl')}
                value={modelUrl}
                onChangeText={setModelUrl}
                style={styles.input}
                placeholder={t('settings.providerSettings.models.modelUrlPlaceholder')}
              />
              <TextInput
                label={t('settings.providerSettings.models.modelName')}
                value={modelName}
                onChangeText={setModelName}
                style={styles.input}
                placeholder={t('settings.providerSettings.models.modelNamePlaceholder')}
              />
              {downloading && (
                <View style={styles.progressContainer}>
                  <ProgressBar progress={progress.receivedBytes / progress.totalBytes} />
                  <Text style={styles.progressText}>
                    {t('settings.providerSettings.models.downloading')} ({Math.round((progress.receivedBytes / progress.totalBytes) * 100)}%)
                  </Text>
                </View>
              )}
            </Dialog.Content>
            <Dialog.Actions>
              <Button onPress={() => setShowModelDialog(false)} disabled={loading}>
                {t('common.cancel')}
              </Button>
              <Button onPress={handleDownloadModel} disabled={loading || !modelUrl.trim() || !modelName.trim()}>
                {t('common.confirm')}
              </Button>
            </Dialog.Actions>
          </Dialog>
        </Portal>
      </View>
    );
  }

  // Cloud AI (Anthropic) Settings
  if (config.id === 'cloud') {
    const settings = config.settings as CloudAISettings;
    return (
      <View style={styles.container}>
        <List.Section>
          <List.Subheader>{t('settings.providerSettings.settings.title')}</List.Subheader>
          <List.Item
            title={t('settings.providerSettings.settings.apiKey.title')}
            description={t('settings.providerSettings.settings.apiKey.description')}
            right={() => (
              <TextInput
                value={String(settings.apiKey)}
                onChangeText={text => {
                  handleUpdate({ 
                    settings: { ...settings, apiKey: text } 
                  });
                }}
                style={styles.input}
                secureTextEntry
                disabled={loading}
              />
            )}
          />
          <List.Item
            title={t('settings.providerSettings.settings.maxTokens.title')}
            description={t('settings.providerSettings.settings.maxTokens.description')}
            right={() => (
              <TextInput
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
                style={styles.numberInput}
                disabled={loading}
              />
            )}
          />
          <List.Item
            title={t('settings.providerSettings.settings.temperature.title')}
            description={t('settings.providerSettings.settings.temperature.description')}
            right={() => (
              <TextInput
                value={String(settings.temperature)}
                onChangeText={text => {
                  const temperature = parseFloat(text);
                  if (!isNaN(temperature)) {
                    handleUpdate({ 
                      settings: { ...settings, temperature } 
                    });
                  }
                }}
                keyboardType="decimal-pad"
                style={styles.numberInput}
                disabled={loading}
              />
            )}
          />
        </List.Section>
      </View>
    );
  }

  return null;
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
  surface: {
    marginHorizontal: 16,
    borderRadius: 8,
    elevation: 1,
  },
  modelActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    marginBottom: 16,
  },
  numberInput: {
    width: 80,
    height: 40,
    marginLeft: 8,
  },
  progressContainer: {
    marginTop: 8,
  },
  progressText: {
    marginTop: 4,
    textAlign: 'center',
  },
  emptyState: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  emptyText: {
    marginBottom: 8,
  },
}); 