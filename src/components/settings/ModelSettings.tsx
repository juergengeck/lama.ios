/**
 * ModelSettings Component
 * 
 * Manages AI model storage and settings:
 * - Lists installed models
 * - Shows model details (size, parameters, etc)
 * - Allows deleting models
 * - Shows model usage stats
 */

import React, { useState, useCallback, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform } from 'react-native';
import { Text, List, IconButton, useTheme as usePaperTheme, Surface, TextInput, Appbar, HelperText, Switch, Divider } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useOne } from '@/providers/app/OneProvider';
import { PREDEFINED_MODELS } from '../../models/ai/predefinedModels';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import type { AppModel } from '@/models/AppModel';
import { useTheme } from '@src/providers/app/AppTheme';
import { useNavigation } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { AIModelManager } from '@src/models/ai/AIModelManager';
import type { AIModelMetadata } from '@src/models/ai/AIModelManager';
import { useInstance } from '@src/providers/app/useInstance';

// Types
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMDefinition, LLMManager } from '../../types/ai';

interface Model extends BaseModel {
  getModelManager: () => LLMManager;
}

interface ModelSettingsProps {
  loading?: boolean;
  error?: string;
}

// Utility functions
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

export function ModelSettings({ loading: parentLoading = false, error: parentError }: ModelSettingsProps) {
  const { t } = useTranslation('settings');
  const { theme, isLoading: themeLoading } = useTheme();
  const paperTheme = usePaperTheme();
  const { instance } = useInstance();
  const navigation = useNavigation();
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();
  const [models, setModels] = useState<AIModelMetadata[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [modelUrl, setModelUrl] = useState('');
  const context = useOne();
  const appModel = context.model as AppModel | undefined;
  const modelManager = appModel?.getModelManager();
  const [importingFromFile, setImportingFromFile] = useState(false);
  const [importingFromAsset, setImportingFromAsset] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importingFile, setImportingFile] = useState<string | null>(null);
  const [aiModel, setAiModel] = useState<AIAssistantModel>();

  // Combine loading and error states
  const isLoading = parentLoading || localLoading || themeLoading;
  const error = parentError || localError;

  useEffect(() => {
    if (appModel?.topicModel && appModel?.leuteModel && appModel?.channelManager) {
      const model = new AIAssistantModel(
        appModel.topicModel,
        appModel.leuteModel,
        appModel.channelManager
      );

      // Create and enter AI topic if needed
      const initAI = async () => {
        try {
          // Create a new topic for AI if none exists
          const topicId = await model.createNewTopic('AI Assistant');
          await model.enterTopicRoom(topicId);
          setAiModel(model);
        } catch (err) {
          // Log but don't treat as error - AI functionality is optional
          console.log('[ModelSettings] Note: AI not initialized:', err);
        }
      };

      initAI();
    }
  }, [appModel]);

  useEffect(() => {
    loadModels();
  }, [modelManager]);

  const loadModels = async () => {
    if (!modelManager) return;
    
    try {
      setLocalLoading(true);
      setLocalError(undefined);
      const modelList = await modelManager.listModels();
      setModels(modelList);
    } catch (err) {
      console.error('[ModelSettings] Failed to load models:', err);
      setLocalError(t('settings.ai.models.error.loadFailed'));
    } finally {
      setLocalLoading(false);
    }
  };

  const handleModelOperation = useCallback(async (operation: () => Promise<void>) => {
    try {
      setLocalLoading(true);
      setLocalError(undefined);
      await operation();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setLocalLoading(false);
    }
  }, []);

  if (isLoading) {
    return (
      <View style={localStyles.loadingContainer}>
        <ActivityIndicator size="large" color={paperTheme.colors.primary} />
        <Text style={{ marginTop: 10 }}>{t('settings.ai.models.loading')}</Text>
      </View>
    );
  }

  if (!modelManager) {
    return (
      <List.Item
        title={t('settings.ai.models.error.noAIModelManager')}
        description={t('settings.ai.models.error.noAIModelManagerDescription')}
        titleStyle={{ color: paperTheme.colors.error }}
      />
    );
  }

  const handleDownload = async (model: LLMDefinition) => {
    if (typeof model.metadata.downloadUrl !== 'string') {
      setLocalError(t('settings.ai.models.error.invalidUrl'));
      return;
    }

    try {
      setDownloading(model.id);
      setLocalError(undefined);
      await modelManager.importFromUrl(model.metadata.downloadUrl);
      await loadModels();
    } catch (err) {
      console.error('[ModelSettings] Failed to download model:', err);
      setLocalError(t('settings.ai.models.error.importFailed'));
    } finally {
      setDownloading(null);
    }
  };

  const handleDelete = async (filename: string) => {
    try {
      await handleModelOperation(async () => {
        await modelManager.deleteModel(filename);
        await loadModels();
      });
    } catch (err) {
      console.error('[ModelSettings] Failed to delete model:', err);
      setLocalError(t('settings.ai.models.error.deleteFailed'));
    }
  };

  const handleFileImport = async () => {
    try {
      setImportingFromFile(true);
      setImportProgress(0);
      setLocalError(undefined);
      
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/octet-stream', '*/*'],
        copyToCacheDirectory: false
      });

      if (result.canceled) {
        return;
      }

      // Set the importing filename
      const fileName = result.assets[0].name;
      setImportingFile(fileName);

      // Get file info for progress tracking
      const fileUri = result.assets[0].uri;
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('Selected file does not exist or size unknown');
      }

      console.log('[ModelSettings] Starting import of file:', fileName, 'size:', fileInfo.size);

      // Import the model
      const metadata = {
        name: fileName,
        architecture: 'unknown',
        contextLength: 2048,
        threads: 4,
        parameters: 0,
        quantization: 'unknown'
      };

      setImportProgress(0.1); // Started copying
      const filename = await modelManager.importFromFile(fileUri, metadata);
      setImportProgress(1); // Done

      console.log('[ModelSettings] Model imported with filename:', filename);

      // Refresh model list
      await loadModels();
    } catch (error) {
      console.error('[ModelSettings] Failed to import model:', error);
      setLocalError(t('settings.ai.models.error.importFailed'));
    } finally {
      setImportingFromFile(false);
      setImportProgress(0);
      setImportingFile(null);
    }
  };

  const handleAssetImport = async () => {
    try {
      setImportingFromAsset(true);
      setLocalError(undefined);
      
      // First, ensure the model directory exists
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
      
      const filename = 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf';
      const destPath = `${modelDir}/${filename}`;
      console.log('[ModelSettings] Target model path:', destPath);
      
      // Try to read directly from the app bundle
      const bundlePath = Platform.select({
        ios: FileSystem.bundleDirectory + 'ios/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
        android: 'file:///android_asset/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf'
      });
      
      if (!bundlePath) {
        throw new Error('Unsupported platform');
      }
      
      console.log('[ModelSettings] Reading from bundle path:', bundlePath);
      
      // Read the file in chunks
      const fileInfo = await FileSystem.getInfoAsync(bundlePath, { size: true });
      if (!fileInfo.exists) {
        console.error('[ModelSettings] File not found at:', bundlePath);
        throw new Error('Model file not found in bundle');
      }
      
      // Copy file to documents directory
      await FileSystem.copyAsync({
        from: bundlePath,
        to: destPath
      });

      // Create metadata
      const metadata: AIModelMetadata = {
        $type$: 'AIModelMetadata',
        filename,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        name: 'DeepSeek Distill Qwen 1.5B',
        architecture: 'qwen2',
        parameters: 1_500_000_000,
        contextLength: 4096,
        threads: 4,
        quantization: 'Q4_K_M',
        lastUsed: new Date().toISOString(),
        usageCount: 0
      };

      // Store metadata
      await storeVersionedObject(metadata);

      // Update provider config if we have an AI model instance
      if (aiModel) {
        const config = aiModel.getProviderConfig('local');
        if (config) {
          await aiModel.updateProviderConfig('local', {
            settings: {
              ...config.settings,
              modelPath: filename,
              modelName: metadata.name,
              architecture: metadata.architecture
            }
          });
          
          // Enable the local provider
          await aiModel.setProviderEnabled('local', true);
        }
      }

      // Reload models list
      await loadModels();
    } catch (error) {
      console.error('[ModelSettings] Import failed:', error);
      setLocalError(error instanceof Error ? error.message : 'Failed to import model');
    } finally {
      setImportingFromAsset(false);
    }
  };

  return (
    <ScrollView style={localStyles.container}>
      {error && (
        <HelperText type="error" style={localStyles.error}>
          {error}
        </HelperText>
      )}

      <Text variant="bodySmall" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.installed')}
      </Text>

      {PREDEFINED_MODELS.map((model) => {
        const isInstalled = models.some(m => m.name === model.name);
        return (
          <List.Item
            key={model.id}
            title={model.name}
            description={`${formatSize(model.size)} • ${formatNumber(model.parameters)} parameters\n${model.metadata.description}`}
            descriptionNumberOfLines={2}
            right={props => (
              <View style={localStyles.actions}>
                {downloading === model.id ? (
                  <ActivityIndicator size="small" color={paperTheme.colors.primary} />
                ) : isInstalled ? (
                  <IconButton
                    icon="delete"
                    iconColor={paperTheme.colors.error}
                    onPress={() => {
                      const installedModel = models.find(m => m.name === model.name);
                      if (installedModel) {
                        handleDelete(installedModel.filename);
                      }
                    }}
                  />
                ) : (
                  <IconButton
                    icon="download"
                    iconColor={paperTheme.colors.primary}
                    onPress={() => handleDownload(model)}
                  />
                )}
              </View>
            )}
          />
        );
      })}

      <Text variant="bodySmall" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.stored')}
      </Text>

      {models.length === 0 ? (
        <List.Item
          title={t('settings.ai.models.noModels')}
          description={t('settings.ai.models.error.noModelsDescription')}
          titleStyle={{ color: paperTheme.colors.onSurfaceVariant }}
        />
      ) : (
        models.map((model) => (
          <List.Item
            key={model.filename}
            title={model.name || 'Unnamed Model'}
            description={`${formatSize(model.size)} • ${formatNumber(model.parameters || 0)} parameters
Last used: ${new Date(model.lastUsed).toLocaleString()}
Times used: ${model.usageCount}`}
            descriptionNumberOfLines={3}
            right={props => (
              <View style={localStyles.actions}>
                <IconButton
                  icon="delete"
                  iconColor={paperTheme.colors.error}
                  onPress={() => handleDelete(model.filename)}
                />
              </View>
            )}
          />
        ))
      )}

      <Text variant="bodySmall" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.import.title')}
      </Text>

      <List.Item
        title="Import Bundled Model"
        description="Import the DeepSeek Distilled 1.5B model from assets"
        right={props => (
          importingFromAsset ? (
            <ActivityIndicator size="small" color={paperTheme.colors.primary} />
          ) : (
            <IconButton
              icon="package-variant"
              iconColor={paperTheme.colors.primary}
              onPress={handleAssetImport}
              disabled={importingFromAsset || importingFromFile}
            />
          )
        )}
      />

      <List.Item
        title={t('settings.ai.models.import.fromFile')}
        description={importingFile || error || t('settings.ai.models.import.error.noFile')}
        right={props => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {importingFromFile ? (
              <>
                <Text style={{ marginRight: 8, color: paperTheme.colors.onSurfaceVariant }}>
                  {Math.min(Math.round(importProgress * 100), 100)}%
                </Text>
                <ActivityIndicator size="small" color={paperTheme.colors.primary} />
              </>
            ) : (
              <IconButton
                icon="file-upload"
                iconColor={paperTheme.colors.primary}
                onPress={handleFileImport}
                disabled={importingFromAsset || importingFromFile}
              />
            )}
          </View>
        )}
      />
      <List.Item
        title={t('settings.ai.models.import.fromUrl')}
        description="No model selected yet"
        right={props => (
          <IconButton
            icon="link"
            iconColor={paperTheme.colors.primary}
            onPress={() => {
              // Handle model import from URL
            }}
          />
        )}
      />
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  error: {
    marginHorizontal: 16,
    marginTop: 8,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    textTransform: 'uppercase',
  },
  settingsSection: {
    marginBottom: 16,
  },
  settingsItem: {
    paddingVertical: 8,
  },
  settingsItemLast: {
    borderBottomWidth: 0,
  },
  settingsDivider: {
    marginVertical: 8,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
}); 
