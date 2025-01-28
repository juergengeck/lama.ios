import React from 'react';
import { View, StyleSheet } from 'react-native';
import { List, TextInput, HelperText, ActivityIndicator } from 'react-native-paper';
import type { AIProviderConfig, LocalAISettings, CloudAISettings } from '../../types/ai.js';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';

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
  const theme = useTheme();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();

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

  // Local AI Settings
  if (config.id === 'local') {
    const settings = config.settings as LocalAISettings;
    return (
      <View style={styles.container}>
        {loading && <ActivityIndicator style={styles.loading} />}
        {error && <HelperText type="error" style={styles.error}>{error}</HelperText>}

        <List.Item
          title={t('settings.providerSettings.settings.threads.title')}
          description={t('settings.providerSettings.settings.threads.description')}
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
              mode="outlined"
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
              mode="outlined"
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
      </View>
    );
  }

  // Cloud AI (Anthropic) Settings
  if (config.id === 'cloud') {
    const settings = config.settings as CloudAISettings;
    return (
      <View style={styles.container}>
        {loading && <ActivityIndicator style={styles.loading} />}
        {error && <HelperText type="error" style={styles.error}>{error}</HelperText>}

        <List.Item
          title={t('settings.providerSettings.settings.apiKey.title')}
          description={t('settings.providerSettings.settings.apiKey.description')}
          right={() => (
            <TextInput
              mode="outlined"
              value={settings.apiKey}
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
              mode="outlined"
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
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 8,
    paddingBottom: 8,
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
  input: {
    minWidth: 120,
    height: 40,
    marginLeft: 8,
  },
  numberInput: {
    width: 100,
    height: 40,
    marginLeft: 8,
  }
}); 