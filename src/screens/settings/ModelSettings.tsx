import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native';
import { List, Switch, TextInput, useTheme, Button } from 'react-native-paper';
import * as FileSystem from 'expo-file-system';
import { ModelManager, type StoredModel } from '../../models/ai/ModelManager';
import { FullmoonModel } from '../../models/ai/FullmoonModel';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import { needsMigration, migrateModelFile } from '../../utils/migration/migration';
import type { ViewStyle, TextStyle } from 'react-native';
import type { ThemeProp } from 'react-native-paper/lib/typescript/types';
import type { ButtonProps } from 'react-native-paper';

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
  return (
    <View style={styles.modelCard}>
      <View style={styles.modelInfo}>
        {'downloadDate' in model ? (
          <>
            <Text style={styles.modelHash}>{model.hash.slice(0, 8)}...</Text>
            {model.metadata?.name && (
              <Text style={styles.modelName}>{model.metadata.name}</Text>
            )}
            <Text style={styles.modelSize}>Size: {formatSize(model.size)}</Text>
            {model.metadata?.architecture && (
              <Text style={styles.modelMeta}>
                {model.metadata.architecture} ({model.metadata.quantization})
              </Text>
            )}
            {model.metadata?.parameters && (
              <Text style={styles.modelMeta}>
                Parameters: {formatNumber(model.metadata.parameters)}
              </Text>
            )}
            {model.metadata?.contextLength && (
              <Text style={styles.modelMeta}>
                Context: {formatNumber(model.metadata.contextLength)} tokens
              </Text>
            )}
            <Text style={styles.modelDate}>
              Downloaded: {model.downloadDate.toLocaleDateString()}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.modelName}>{model.name}</Text>
            <Text style={styles.modelSize}>{model.size}</Text>
            {model.architecture && (
              <Text style={styles.modelMeta}>
                {model.architecture} ({model.quantization})
              </Text>
            )}
            {model.parameters && (
              <Text style={styles.modelMeta}>
                Parameters: {formatNumber(model.parameters)}
              </Text>
            )}
            {model.contextLength && (
              <Text style={styles.modelMeta}>
                Context: {formatNumber(model.contextLength)} tokens
              </Text>
            )}
          </>
        )}
      </View>
      {onDelete && (
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => onDelete(model.hash as SHA256Hash<BLOB>)}
        >
          <Text style={styles.deleteButtonText}>Delete</Text>
        </TouchableOpacity>
      )}
      {onDownload && model && !('downloadDate' in model) && (
        <Button
          mode="contained"
          onPress={() => onDownload(model)}
          disabled={downloading}
          children="Download"
        />
      )}
    </View>
  );
}

export function ModelSettings() {
  const theme = useTheme();
  const [models, setModels] = useState<StoredModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null);
  const [metalSupport, setMetalSupport] = useState(false);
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
      const result = await modelManager.storeModel(modelBuffer, {
        name: modelInfo.name,
        architecture: modelInfo.architecture,
        parameters: modelInfo.parameters,
        contextLength: modelInfo.contextLength,
        quantization: modelInfo.quantization
      });

      // Clean up temporary files
      await FileSystem.deleteAsync(downloadDir, { idempotent: true });

      // Refresh stored models list
      await loadStoredModels();

      Alert.alert(
        'Success',
        `Model downloaded and stored with hash: ${result.hash}`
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
      const result = await modelManager.storeModel(modelBuffer);

      // Clean up
      await FileSystem.deleteAsync(downloadDir, { idempotent: true });

      // Refresh stored models list
      await loadStoredModels();

      Alert.alert(
        'Success',
        `Model downloaded and stored with hash: ${result.hash}`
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

  const handleModelSelect = (model: ModelInfo) => {
    setSelectedModel(model);
  };

  const handleImportModel = async () => {
    // Implementation of handleImportModel
  };

  const handleDeleteModel = async (hash: SHA256Hash<BLOB>) => {
    // Implementation of handleDeleteModel
  };

  return (
    <ScrollView style={styles.container}>
      <List.Section children={
        <>
          <List.Subheader children="Available Models" />
          <View>
            {models.map((model) => (
              <List.Item
                key={model.hash}
                title={model.metadata?.name || model.hash}
                description={`${(model.size / 1024 / 1024).toFixed(1)} MB`}
                onPress={() => handleModelSelect(model)}
                right={(props) => (
                  <List.Icon {...props} icon={selectedModel?.hash === model.hash ? 'check' : 'chevron-right'} />
                )}
              />
            ))}
          </View>
        </>
      } />

      {selectedModel && (
        <List.Section children={
          <>
            <List.Subheader children="Model Details" />
            <View>
              <List.Item
                title="Architecture"
                description={selectedModel.metadata?.architecture || 'Unknown'}
              />
              <List.Item
                title="Parameters"
                description={selectedModel.metadata?.parameters?.toLocaleString() || 'Unknown'}
              />
              <List.Item
                title="Context Length"
                description={selectedModel.metadata?.contextLength?.toLocaleString() || 'Unknown'}
              />
              <List.Item
                title="Quantization"
                description={selectedModel.metadata?.quantization || 'None'}
              />
            </View>
          </>
        } />
      )}

      <List.Section children={
        <>
          <List.Subheader children="Hardware Support" />
          <View>
            <List.Item
              title="Metal Acceleration"
              right={() => <Switch value={metalSupport} disabled />}
            />
          </View>
        </>
      } />

      <View style={styles.actions}>
        <Button
          mode="contained"
          onPress={handleImportModel}
          loading={loading}
          disabled={loading}
          children="Import Model"
        />
        {selectedModel && (
          <Button
            mode="outlined"
            onPress={() => handleDeleteModel(selectedModel.hash)}
            disabled={loading}
            style={{ marginTop: 8 }}
            children="Delete Model"
          />
        )}
      </View>

      <View style={styles.customSection}>
        <Text style={styles.subtitle}>Custom Model URL</Text>
        <TextInput
          style={styles.input}
          value={customUrl}
          onChangeText={setCustomUrl}
          placeholder="Enter model URL"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          mode="contained"
          onPress={downloadFromCustomUrl}
          disabled={downloading}
          children="Download Custom Model"
        />
      </View>

      {downloading && (
        <View style={styles.progressContainer}>
          <ActivityIndicator size="large" />
          <Text style={styles.progressText}>
            Downloading... {Math.round(progress * 100)}%
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  actions: {
    marginTop: 16,
    gap: 8,
  },
  customSection: {
    marginTop: 30,
  },
  subtitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 5,
    padding: 10,
    marginBottom: 10,
  },
  progressContainer: {
    marginTop: 20,
    alignItems: 'center',
  },
  progressText: {
    marginTop: 10,
    fontSize: 16,
  },
  modelCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
    marginBottom: 10,
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
  },
  modelInfo: {
    flex: 1,
  },
  modelName: {
    fontSize: 18,
    fontWeight: '500',
  },
  modelSize: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  modelHash: {
    fontSize: 16,
    fontFamily: 'monospace',
  },
  modelDate: {
    fontSize: 14,
    color: '#666',
  },
  deleteButton: {
    backgroundColor: '#ff4444',
    padding: 8,
    borderRadius: 5,
  },
  deleteButtonText: {
    color: '#fff',
    fontWeight: '500',
  },
  modelMeta: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
}); 