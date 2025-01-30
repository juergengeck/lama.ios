import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform } from 'react-native';
import { List, Switch, TextInput, useTheme, Surface, Text, IconButton, Appbar } from 'react-native-paper';
import * as FileSystem from 'expo-file-system';
import { ModelManager } from '../../models/ai/ModelManager';
import type { AIModelMetadata } from '../../models/ai/ModelManager';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import type { AppModel } from '@/models/AppModel';
import { useTranslation } from 'react-i18next';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useNavigation } from '@react-navigation/native';

interface ModelInfo {
  hash: SHA256Hash<BLOB>;
  path: string;
  size: number;
  name?: string;
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
  downloadUrl: string;
}

const PREDEFINED_MODELS: ModelInfo[] = [
  {
    name: 'DeepSeek 7B',
    size: 4_000_000_000, // ~4GB in bytes
    hash: 'deepseek-ai/deepseek-coder-7b-instruct' as SHA256Hash<BLOB>,
    architecture: 'DeepSeek',
    parameters: 7_000_000_000,
    contextLength: 8192,
    quantization: 'Q4_0',
    path: 'models/deepseek-coder-7b-instruct.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-7B-instruct-GGUF/resolve/main/deepseek-coder-7b-instruct.Q4_0.gguf'
  },
  {
    name: 'Tiny Llama 1.1B',
    size: 1_000_000_000, // ~1GB in bytes
    hash: 'TinyLlama-1.1B-Chat-v1.0' as SHA256Hash<BLOB>,
    architecture: 'Llama-2',
    parameters: 1_100_000_000,
    contextLength: 2048,
    quantization: 'Q4_0',
    path: 'models/tinyllama-1.1b-chat-v1.0.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_0.gguf'
  },
  {
    name: 'Phi-2',
    size: 2_700_000_000, // ~2.7GB in bytes
    hash: 'microsoft/phi-2' as SHA256Hash<BLOB>,
    architecture: 'Transformer',
    parameters: 2_700_000_000,
    contextLength: 2048,
    quantization: 'Q4_0',
    path: 'models/phi-2.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/phi-2-GGUF/resolve/main/phi-2.Q4_0.gguf'
  },
  {
    name: 'Mistral 7B',
    size: 4_100_000_000, // ~4.1GB in bytes
    hash: 'mistralai/Mistral-7B-v0.1' as SHA256Hash<BLOB>,
    architecture: 'Mistral',
    parameters: 7_000_000_000,
    contextLength: 8192,
    quantization: 'Q4_0',
    path: 'models/mistral-7b-v0.1.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/Mistral-7B-v0.1-GGUF/resolve/main/mistral-7b-v0.1.Q4_0.gguf'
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
  if (num >= 1e9) return `${(num / 1e9).toFixed(1)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(1)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return num.toString();
}

interface ModelCardProps {
  model: ModelInfo | AIModelMetadata;
  onDelete?: (hash: SHA256Hash<BLOB>) => Promise<void>;
  onDownload?: (model: ModelInfo) => Promise<void>;
  downloading?: boolean;
  progress?: number;
}

function ModelCard({ model, onDelete, onDownload, downloading, progress }: ModelCardProps) {
  const { t } = useTranslation('settings');
  const { theme } = useAppTheme();
  const isMetadata = 'weightHash' in model;
  const hash = isMetadata ? model.weightHash : model.hash;

  if (!theme) {
    return null;
  }

  return (
    <Surface style={[styles.modelCard, { backgroundColor: theme.colors.surfaceVariant }]} elevation={1}>
      <View style={styles.modelInfo}>
        <Text style={[styles.modelHash, { color: theme.colors.onSurfaceVariant }]}>
          {hash}
        </Text>
        {model.name && (
          <Text style={[styles.modelName, { color: theme.colors.onSurface }]}>
            {model.name}
          </Text>
        )}
        <Text style={[styles.modelSize, { color: theme.colors.onSurfaceVariant }]}>
          {formatSize(model.size)}
        </Text>
        {model.architecture && (
          <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
            {t('settings.ai.models.architecture')}: {model.architecture}
          </Text>
        )}
        {model.parameters && (
          <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
            {t('settings.ai.models.parameters')}: {formatNumber(model.parameters)}
          </Text>
        )}
        {model.contextLength && (
          <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
            {t('settings.ai.models.contextLength')}: {model.contextLength}
          </Text>
        )}
        {model.quantization && (
          <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
            {t('settings.ai.models.quantization')}: {model.quantization}
          </Text>
        )}
        {isMetadata && model.createdAt && (
          <Text style={[styles.modelDate, { color: theme.colors.onSurfaceVariant }]}>
            {new Date(model.createdAt).toLocaleString()}
          </Text>
        )}
        <View style={styles.buttonContainer}>
          {onDownload && !isMetadata && (
            <IconButton
              icon={downloading ? 'progress-download' : 'download'}
              mode="contained"
              onPress={() => onDownload(model as ModelInfo)}
              disabled={downloading}
              loading={downloading}
              theme={theme}
            />
          )}
          {onDelete && isMetadata && (
            <IconButton
              icon="delete"
              mode="contained-tonal"
              onPress={() => onDelete(hash)}
              style={styles.deleteButton}
              theme={theme}
            />
          )}
        </View>
      </View>
    </Surface>
  );
}

export function ModelSettings() {
  const { t } = useTranslation('settings');
  const { theme } = useAppTheme();
  const navigation = useNavigation();
  const [models, setModels] = useState<AIModelMetadata[]>([]);
  const [downloading, setDownloading] = useState<SHA256Hash<BLOB> | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [modelUrl, setModelUrl] = useState('');
  const context = useOne();
  const appModel = context.model as AppModel | undefined;
  const modelManager = appModel?.getModelManager();

  if (!modelManager) {
    return (
      <View style={styles.container}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => navigation.goBack()} />
          <Appbar.Content title={t('settings.ai.models.title')} />
        </Appbar.Header>
        <Text style={[styles.error, { color: theme?.colors.error }]}>
          {t('settings.ai.models.error.managerNotAvailable')}
        </Text>
      </View>
    );
  }

  const loadModels = useCallback(async () => {
    const availableModels = await modelManager.listModels();
    setModels(availableModels);
  }, [modelManager]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const handleDelete = useCallback(async (hash: SHA256Hash<BLOB>) => {
    try {
      await modelManager.deleteModel(hash);
      await loadModels();
    } catch (error) {
      console.error('Failed to delete model:', error);
    }
  }, [modelManager, loadModels]);

  const handleDownload = useCallback(async (model: ModelInfo) => {
    try {
      setDownloading(model.hash);
      setDownloadProgress(0);

      const downloadResumable = FileSystem.createDownloadResumable(
        model.downloadUrl,
        FileSystem.documentDirectory + model.path,
        {},
        (downloadProgress) => {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          setDownloadProgress(progress);
        }
      );

      const result = await downloadResumable.downloadAsync();
      if (!result) {
        throw new Error('Download failed');
      }

      const base64 = await FileSystem.readAsStringAsync(result.uri, { encoding: FileSystem.EncodingType.Base64 });
      const modelBuffer = Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer;

      await modelManager.storeModel(modelBuffer, {
        name: model.name,
        architecture: model.architecture,
        parameters: model.parameters,
        contextLength: model.contextLength,
        quantization: model.quantization,
      });

      await loadModels();
    } catch (error) {
      console.error('Failed to download model:', error);
    } finally {
      setDownloading(null);
      setDownloadProgress(0);
    }
  }, [modelManager, loadModels]);

  const handleDownloadFromUrl = useCallback(async () => {
    if (!modelUrl) return;

    try {
      setDownloading('custom' as SHA256Hash<BLOB>);
      setDownloadProgress(0);

      const downloadResumable = FileSystem.createDownloadResumable(
        modelUrl,
        FileSystem.documentDirectory + 'models/custom.gguf',
        {},
        (downloadProgress) => {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          setDownloadProgress(progress);
        }
      );

      const result = await downloadResumable.downloadAsync();
      if (!result) {
        throw new Error('Download failed');
      }

      const base64 = await FileSystem.readAsStringAsync(result.uri, { encoding: FileSystem.EncodingType.Base64 });
      const modelBuffer = Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer;

      await modelManager.storeModel(modelBuffer);

      await loadModels();
      setModelUrl('');
    } catch (error) {
      console.error('Failed to download model:', error);
    } finally {
      setDownloading(null);
      setDownloadProgress(0);
    }
  }, [modelUrl, modelManager, loadModels]);

  if (!theme) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={t('settings.ai.models.title')} />
      </Appbar.Header>
      
      <ScrollView style={styles.content}>
        <Text style={[styles.sectionHeader, { color: theme.colors.onSurface }]}>
          {t('settings.ai.models.available')}
        </Text>
        {PREDEFINED_MODELS.map((model) => (
          <ModelCard
            key={model.hash}
            model={model}
            onDownload={handleDownload}
            downloading={downloading === model.hash}
            progress={downloading === model.hash ? downloadProgress : undefined}
          />
        ))}

        <Text style={[styles.sectionHeader, { color: theme.colors.onSurface }]}>
          {t('settings.ai.models.stored')}
        </Text>
        {models.map((model) => (
          <ModelCard
            key={model.weightHash}
            model={model}
            onDelete={handleDelete}
            downloading={downloading === model.weightHash}
          />
        ))}

        <Text style={[styles.sectionHeader, { color: theme.colors.onSurface }]}>
          {t('settings.ai.models.download.title')}
        </Text>
        <Surface style={[styles.downloadSection, { backgroundColor: theme.colors.surfaceVariant }]} elevation={1}>
          <TextInput
            mode="outlined"
            label={t('settings.ai.models.download.url')}
            value={modelUrl}
            onChangeText={setModelUrl}
            style={styles.urlInput}
            theme={theme}
          />
          <IconButton
            icon="download"
            mode="contained"
            onPress={handleDownloadFromUrl}
            disabled={!modelUrl || downloading !== null}
            loading={downloading === 'custom' as SHA256Hash<BLOB>}
            theme={theme}
          />
        </Surface>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 8,
    marginTop: 16,
    textTransform: 'uppercase',
  },
  modelCard: {
    marginVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
  },
  modelInfo: {
    padding: 16,
  },
  modelHash: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
    }),
  },
  modelName: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
  },
  modelSize: {
    fontSize: 14,
    opacity: 0.7,
    marginBottom: 4,
  },
  modelMeta: {
    fontSize: 14,
    opacity: 0.7,
    marginBottom: 2,
  },
  modelDate: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 4,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  deleteButton: {
    marginLeft: 8,
  },
  downloadSection: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 10,
  },
  urlInput: {
    flex: 1,
    marginRight: 8,
  },
  error: {
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 16,
  },
}); 