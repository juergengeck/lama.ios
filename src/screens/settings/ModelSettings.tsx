import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert, TouchableOpacity, ActivityIndicator, FlatList, Platform } from 'react-native';
import { List, Switch, TextInput, useTheme, Surface, Text } from 'react-native-paper';
import * as FileSystem from 'expo-file-system';
import { ModelManager } from '../../models/ai/ModelManager';
import type { StoredModel } from '../../models/ai/ModelManager';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import { Button } from '@/components/Button';

interface ModelInfo {
  hash: SHA256Hash<BLOB>;
  path: string;
  size: number;
  name?: string;
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
  metadata?: {
    name?: string;
    architecture?: string;
    parameters?: number;
    contextLength?: number;
    quantization?: string;
  };
}

const PREDEFINED_MODELS: Partial<ModelInfo>[] = [
  {
    name: 'Tiny Llama 1.1B',
    size: 1_000_000_000, // ~1GB in bytes
    hash: 'TinyLlama-1.1B-Chat-v1.0' as SHA256Hash<BLOB>,
    architecture: 'Llama-2',
    parameters: 1_100_000_000,
    contextLength: 2048,
    quantization: 'Q4_0'
  },
  {
    name: 'Phi-2',
    size: 2_700_000_000, // ~2.7GB in bytes
    hash: 'microsoft/phi-2' as SHA256Hash<BLOB>,
    architecture: 'Transformer',
    parameters: 2_700_000_000,
    contextLength: 2048,
    quantization: 'Q4_0'
  }
];

function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function formatNumber(num: number): string {
  if (num >= 1e9) {
    return `${(num / 1e9).toFixed(1)}B`;
  }
  if (num >= 1e6) {
    return `${(num / 1e6).toFixed(1)}M`;
  }
  if (num >= 1e3) {
    return `${(num / 1e3).toFixed(1)}K`;
  }
  return num.toString();
}

interface ModelCardProps {
  model: ModelInfo | StoredModel;
  onDelete?: (hash: SHA256Hash<BLOB>) => void;
  onDownload?: (model: ModelInfo) => void;
  downloading?: boolean;
}

function ModelCard({ model, onDelete, onDownload, downloading }: ModelCardProps) {
  const theme = useTheme();
  
  return (
    <Surface style={[styles.modelCard, { backgroundColor: theme.colors.surfaceVariant }]} elevation={1}>
      <View style={styles.modelInfo}>
        {'downloadDate' in model ? (
          <>
            <Text style={[styles.modelHash, { color: theme.colors.onSurfaceVariant }]}>{model.hash.slice(0, 8)}...</Text>
            {model.metadata?.name && (
              <Text style={[styles.modelName, { color: theme.colors.onSurface }]}>{model.metadata.name}</Text>
            )}
            <Text style={[styles.modelSize, { color: theme.colors.onSurfaceVariant }]}>Size: {formatSize(model.size)}</Text>
            {model.metadata?.architecture && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                {model.metadata.architecture} ({model.metadata.quantization})
              </Text>
            )}
            {model.metadata?.parameters && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Parameters: {formatNumber(model.metadata.parameters)}
              </Text>
            )}
            {model.metadata?.contextLength && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Context: {formatNumber(model.metadata.contextLength)} tokens
              </Text>
            )}
            <Text style={[styles.modelDate, { color: theme.colors.onSurfaceVariant }]}>
              Downloaded: {model.downloadDate.toLocaleDateString()}
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.modelName, { color: theme.colors.onSurface }]}>{model.name}</Text>
            <Text style={[styles.modelSize, { color: theme.colors.onSurfaceVariant }]}>Size: {formatSize(model.size)}</Text>
            {model.architecture && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                {model.architecture} ({model.quantization})
              </Text>
            )}
            {model.parameters && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Parameters: {formatNumber(model.parameters)}
              </Text>
            )}
            {model.contextLength && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Context: {formatNumber(model.contextLength)} tokens
              </Text>
            )}
          </>
        )}
      </View>
      <View style={styles.buttonContainer}>
        {onDelete && (
          <Button
            mode="outlined"
            onPress={() => onDelete(model.hash as SHA256Hash<BLOB>)}
            style={[styles.button, styles.deleteButton]}
            textColor={theme.colors.error}
          >
            Delete
          </Button>
        )}
        {onDownload && model && !('downloadDate' in model) && (
          <Button
            mode="contained"
            onPress={() => onDownload(model)}
            loading={downloading}
            disabled={downloading}
            style={styles.button}
          >
            Download
          </Button>
        )}
      </View>
    </Surface>
  );
}

export function ModelSettings() {
  const theme = useTheme();
  const { model } = useOne();
  const [models, setModels] = useState<StoredModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null);
  const [customUrl, setCustomUrl] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const modelManager = new ModelManager();

  // Load stored models on mount
  useEffect(() => {
    loadStoredModels();
  }, []);

  const loadStoredModels = async () => {
    try {
      const models = await modelManager.listModels();
      setModels(models);
    } catch (error) {
      Alert.alert('Error', 'Failed to load stored models');
    }
  };

  const deleteModel = async (hash: SHA256Hash<BLOB>) => {
    Alert.alert(
      'Delete Model',
      'Are you sure you want to delete this model?',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await modelManager.deleteModel(hash);
              await loadStoredModels(); // Refresh list
              Alert.alert('Success', 'Model deleted successfully');
            } catch (error) {
              Alert.alert('Error', `Failed to delete model: ${error}`);
            }
          }
        }
      ]
    );
  };

  const downloadModel = async (modelInfo: ModelInfo) => {
    if (!model) {
      Alert.alert('Error', 'Model instance not available');
      return;
    }

    try {
      setDownloading(true);
      setProgress(0);

      // Create download URL based on model hash
      const baseUrl = 'https://huggingface.co';
      const modelUrl = `${baseUrl}/${modelInfo.hash}/resolve/main`;
      
      // Create temporary directory for download
      const downloadDir = `${FileSystem.cacheDirectory}model-download`;
      await FileSystem.makeDirectoryAsync(downloadDir, { intermediates: true });

      // Download model files
      const files = ['config.json', 'model.safetensors', 'tokenizer.json'];
      for (const file of files) {
        const fileUrl = `${modelUrl}/${file}`;
        const localPath = `${downloadDir}/${file}`;

        const downloadResumable = FileSystem.createDownloadResumable(
          fileUrl,
          localPath,
          {},
          (downloadProgress) => {
            const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
            setProgress(progress);
          }
        );

        await downloadResumable.downloadAsync();
      }

      // Read downloaded files and store in blob storage
      const configData = await FileSystem.readAsStringAsync(`${downloadDir}/config.json`);
      const modelData = await FileSystem.readAsStringAsync(`${downloadDir}/model.safetensors`, {
        encoding: FileSystem.EncodingType.Base64
      });
      const tokenizerData = await FileSystem.readAsStringAsync(`${downloadDir}/tokenizer.json`);

      // Store in blob storage with metadata
      const modelBuffer = Uint8Array.from(atob(modelData), c => c.charCodeAt(0)).buffer;
      
      // Store model in ModelManager
      const result = await modelManager.storeModel(modelBuffer, {
        name: modelInfo.name,
        architecture: modelInfo.architecture,
        parameters: modelInfo.parameters,
        contextLength: modelInfo.contextLength,
        quantization: modelInfo.quantization
      });

      // Update AI provider config
      const aiModel = model.topicModel as unknown as AIAssistantModel;
      await aiModel.updateProviderConfig('local', {
        enabled: true,
        settings: {
          modelBlobHash: result.hash,
          threads: 4,
          batchSize: 512,
          temperature: 0.7
        }
      });

      // Clean up temporary files
      await FileSystem.deleteAsync(downloadDir, { idempotent: true });

      // Refresh stored models list
      await loadStoredModels();

      Alert.alert(
        'Success',
        'Model downloaded and stored successfully'
      );

    } catch (error) {
      Alert.alert(
        'Error',
        `Failed to download model: ${error}`
      );
    } finally {
      setDownloading(false);
      setProgress(0);
    }
  };

  const downloadFromCustomUrl = async () => {
    if (!customUrl) {
      Alert.alert('Error', 'Please enter a URL');
      return;
    }

    if (!model) {
      Alert.alert('Error', 'Model instance not available');
      return;
    }

    try {
      setDownloading(true);
      setProgress(0);

      // Download model file
      const downloadDir = `${FileSystem.cacheDirectory}model-download`;
      await FileSystem.makeDirectoryAsync(downloadDir, { intermediates: true });
      
      const downloadResumable = FileSystem.createDownloadResumable(
        customUrl,
        `${downloadDir}/model.safetensors`,
        {},
        (downloadProgress) => {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          setProgress(progress);
        }
      );

      await downloadResumable.downloadAsync();

      // Read and store in blob storage
      const modelData = await FileSystem.readAsStringAsync(`${downloadDir}/model.safetensors`, {
        encoding: FileSystem.EncodingType.Base64
      });
      
      const modelBuffer = Uint8Array.from(atob(modelData), c => c.charCodeAt(0)).buffer;
      
      // Store model in ModelManager
      const result = await modelManager.storeModel(modelBuffer);

      // Update AI provider config
      const aiModel = model.topicModel as unknown as AIAssistantModel;
      await aiModel.updateProviderConfig('local', {
        enabled: true,
        settings: {
          modelBlobHash: result.hash,
          threads: 4,
          batchSize: 512,
          temperature: 0.7
        }
      });

      // Clean up
      await FileSystem.deleteAsync(downloadDir, { idempotent: true });

      // Refresh stored models list
      await loadStoredModels();

      Alert.alert(
        'Success',
        'Model downloaded and stored successfully'
      );

    } catch (error) {
      Alert.alert(
        'Error',
        `Failed to download model: ${error}`
      );
    } finally {
      setDownloading(false);
      setProgress(0);
    }
  };

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <List.Section>
        <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onBackground }]}>
          Available Models
        </Text>
        {PREDEFINED_MODELS.map((model, index) => (
          <ModelCard
            key={index}
            model={model as ModelInfo}
            onDownload={downloadModel}
            downloading={downloading}
          />
        ))}
      </List.Section>

      <List.Section>
        <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onBackground }]}>
          Stored Models
        </Text>
        {models.map((model, index) => (
          <ModelCard
            key={index}
            model={model}
            onDelete={deleteModel}
          />
        ))}
      </List.Section>

      <List.Section>
        <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onBackground }]}>
          Download from URL
        </Text>
        <Surface style={[styles.urlSection, { backgroundColor: theme.colors.surfaceVariant }]} elevation={1}>
          <TextInput
            mode="outlined"
            label="Model URL"
            value={customUrl}
            onChangeText={setCustomUrl}
            disabled={downloading}
            style={styles.input}
          />
          <Button
            title="Download"
            onPress={downloadFromCustomUrl}
            loading={downloading}
            disabled={downloading || !customUrl}
            style={styles.button}
            icon="download"
          />
          {downloading && (
            <View style={styles.progressContainer}>
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                Downloading: {Math.round(progress * 100)}%
              </Text>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          )}
        </Surface>
      </List.Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  urlSection: {
    margin: 16,
    padding: 16,
    borderRadius: 12,
  },
  input: {
    marginBottom: 16,
  },
  button: {
    marginBottom: 8,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  modelCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    marginHorizontal: 4,
  },
  modelInfo: {
    flex: 1,
    marginBottom: 16,
  },
  modelHash: {
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
    }),
    fontSize: 12,
    marginBottom: 4,
  },
  modelName: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  modelSize: {
    fontSize: 14,
    marginBottom: 4,
  },
  modelMeta: {
    fontSize: 14,
    marginBottom: 4,
  },
  modelDate: {
    fontSize: 14,
    marginTop: 8,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  deleteButton: {
    borderColor: 'transparent',
  },
}); 