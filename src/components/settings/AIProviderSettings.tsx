import React from 'react';
import { View, StyleSheet } from 'react-native';
import { List, TextInput, HelperText, ActivityIndicator } from 'react-native-paper';
import type { AIProviderConfig } from '../../types/ai.js';

interface AIProviderSettingsProps {
  config: AIProviderConfig;
  onUpdate: (config: Partial<AIProviderConfig>) => Promise<void>;
}

export function AIProviderSettings({ config, onUpdate }: AIProviderSettingsProps) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const handleUpdate = async (update: Partial<AIProviderConfig>) => {
    try {
      setLoading(true);
      setError(undefined);
      await onUpdate(update);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings');
    } finally {
      setLoading(false);
    }
  };

  // Local AI (Fullmoon) Settings
  if (config.id === 'local') {
    return (
      <View style={styles.container}>
        <List.Section>
          <List.Subheader>Local AI Settings</List.Subheader>
          <List.Item
            title="Thread Count"
            description="Number of inference threads"
            right={() => (
              <TextInput
                value={String(config.settings.threads ?? 4)}
                onChangeText={text => {
                  const threads = parseInt(text, 10);
                  if (!isNaN(threads)) {
                    handleUpdate({ 
                      settings: { ...config.settings, threads } 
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
            title="Batch Size"
            description="Inference batch size"
            right={() => (
              <TextInput
                value={String(config.settings.batchSize ?? 512)}
                onChangeText={text => {
                  const batchSize = parseInt(text, 10);
                  if (!isNaN(batchSize)) {
                    handleUpdate({ 
                      settings: { ...config.settings, batchSize } 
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
            title="Temperature"
            description="Model temperature (0.1-2.0)"
            right={() => (
              <TextInput
                value={String(config.settings.temperature ?? 0.7)}
                onChangeText={text => {
                  const temperature = parseFloat(text);
                  if (!isNaN(temperature)) {
                    handleUpdate({ 
                      settings: { ...config.settings, temperature } 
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

  // Cloud AI (Anthropic) Settings
  if (config.id === 'cloud') {
    return (
      <View style={styles.container}>
        <List.Section>
          <List.Subheader>Cloud AI Settings</List.Subheader>
          <List.Item
            title="API Key"
            description="Your Anthropic API key"
            right={() => (
              <TextInput
                value={String(config.settings.apiKey ?? '')}
                onChangeText={apiKey => 
                  handleUpdate({ 
                    settings: { ...config.settings, apiKey } 
                  })
                }
                secureTextEntry
                style={styles.textInput}
                disabled={loading}
              />
            )}
          />
          <List.Item
            title="Max Tokens"
            description="Maximum response length"
            right={() => (
              <TextInput
                value={String(config.settings.maxTokens ?? 1000)}
                onChangeText={text => {
                  const maxTokens = parseInt(text, 10);
                  if (!isNaN(maxTokens)) {
                    handleUpdate({ 
                      settings: { ...config.settings, maxTokens } 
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
            title="Temperature"
            description="Model temperature (0-1)"
            right={() => (
              <TextInput
                value={String(config.settings.temperature ?? 0.7)}
                onChangeText={text => {
                  const temperature = parseFloat(text);
                  if (!isNaN(temperature)) {
                    handleUpdate({ 
                      settings: { ...config.settings, temperature } 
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
  numberInput: {
    width: 80,
    height: 40,
    textAlign: 'center',
  },
  textInput: {
    width: 200,
    height: 40,
  },
  error: {
    marginHorizontal: 16,
  },
}); 