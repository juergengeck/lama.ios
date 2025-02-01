/**
 * AIModelSettings Component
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
import type { AppModel } from '@/models/AppModel';
import { useTheme } from '@src/providers/app/AppTheme';
import { useNavigation } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { storeVersionedObject, storeIdObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { AIModelManager } from '@src/models/ai/AIModelManager';
import type { AIModelMetadata } from '@src/models/ai/AIModelManager';
import { useInstance } from '@src/providers/app/useInstance';
import type { AIMetadata } from '../../@OneObjectInterfaces';
import type { Instance } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';

// Types
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMDefinition, LLMManager } from '../../types/ai';

interface Model extends BaseModel {
  getModelManager: () => LLMManager;
}

interface AIModelSettingsProps {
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

export function AIModelSettings({ loading: parentLoading = false, error: parentError }: AIModelSettingsProps) {
  const { t } = useTranslation('settings');
  const { theme, isLoading: themeLoading } = useTheme();
  const paperTheme = usePaperTheme();
  const { instance } = useInstance();
  const navigation = useNavigation();
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();
  const [models, setModels] = useState<AIMetadata[]>([]);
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
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Combine loading and error states
  const isLoading = parentLoading || localLoading || themeLoading;
  const error = parentError || localError;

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
      console.error('[AIModelSettings] Failed to load models:', err);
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

  const handleFileImport = async () => {
    if (!modelManager) {
      setLocalError('Model manager not available');
      return;
    }

    if (!appModel?.aiAssistantModel) {
      setLocalError('AIAssistantModel not available');
      return;
    }

    try {
      setImportingFromFile(true);
      setImportProgress(0.1);
      setLocalError(undefined);

      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/octet-stream', '*/*'],
        copyToCacheDirectory: false
      });

      if (result.canceled || !result.assets[0].uri) {
        return;
      }

      // Set the importing filename
      const fileName = result.assets[0].name;
      const fileUri = result.assets[0].uri;
      setImportingFile(fileName);

      // Get file info for progress tracking
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('Selected file does not exist or size unknown');
      }

      console.log('[AIModelSettings] Starting import of file:', fileName, 'size:', fileInfo.size);

      // First import the model file to get it into our storage
      const modelMetadata = await modelManager.importFromFile(fileUri, {
        filename: fileName,
        name: fileName.replace(/\.[^/.]+$/, ''), // Remove file extension
        modelType: 'local',
        capabilities: ['chat', 'inference'],
        architecture: 'qwen2',
        contextLength: 4096,
        threads: 4
      });
      setImportProgress(0.3);

      // Now create the AI contact with the same metadata
      const { personIdHash, someoneIdHash } = await appModel.aiAssistantModel.createAIContact(
        modelMetadata.name,
        {
          name: modelMetadata.name,
          version: '1.0',
          architecture: modelMetadata.architecture || 'qwen2',
          parameters: 1_500_000_000,
          temperature: 0.7,
          maxTokens: modelMetadata.contextLength
        },
        'local'
      );
      setImportProgress(0.6);

      // Update the metadata with the IDs
      await modelManager.importFromFile(fileUri, {
        ...modelMetadata,
        personId: personIdHash,
        someoneId: someoneIdHash
      });
      setImportProgress(0.8);

      // Update provider config to use the stored model path
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      await appModel.aiAssistantModel.updateProviderConfig('local', {
        settings: {
          modelPath: `${modelDir}/${fileName}`,
          threads: modelMetadata.threads || 4,
          batchSize: 512
        }
      });
      setImportProgress(0.9);

      // Enable provider
      await appModel.aiAssistantModel.setProviderEnabled('local', true);
      setImportProgress(1.0);

      // Refresh model list
      await loadModels();
    } catch (error) {
      console.error('[AIModelSettings] Import failed:', error);
      setLocalError(error instanceof Error ? error.message : 'Failed to import model');
    } finally {
      setImportingFromFile(false);
      setImportProgress(0);
      setImportingFile(null);
    }
  };

  const handleAssetImport = async () => {
    if (!modelManager) {
      setLocalError('Model manager not available');
      return;
    }

    if (!appModel?.aiAssistantModel) {
      setLocalError('AIAssistantModel not available');
      return;
    }

    try {
      setImportingFromAsset(true);
      setImportProgress(0.1);
      setLocalError(undefined);
      
      const filename = 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf';
      const modelName = 'DeepSeek Distill Qwen 1.5B';
      const bundlePath = Platform.select({
        ios: FileSystem.bundleDirectory + 'ios/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
        android: 'file:///android_asset/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf'
      });

      if (!bundlePath) {
        throw new Error('Unsupported platform');
      }

      // First import the model file to get initial metadata
      const modelMetadata = await modelManager.importFromFile(bundlePath, {
        filename,
        name: modelName,
        modelType: 'local',
        capabilities: ['chat', 'inference'],
        architecture: 'qwen2',
        contextLength: 4096,
        threads: 4
      });
      setImportProgress(0.3);

      // Create the AI contact to get proper IDs
      const { personIdHash, someoneIdHash } = await appModel.aiAssistantModel.createAIContact(
        modelName,
        {
          name: modelName,
          version: '1.0',
          architecture: 'qwen2',
          parameters: 1_500_000_000,
          temperature: 0.7,
          maxTokens: 4096
        },
        'local'
      );
      setImportProgress(0.6);

      // Update metadata with the proper IDs
      await modelManager.importFromFile(bundlePath, {
        ...modelMetadata,
        personId: personIdHash,
        someoneId: someoneIdHash
      });
      setImportProgress(0.8);

      // Update provider config to use bundled path
      await appModel.aiAssistantModel.updateProviderConfig('local', {
        settings: {
          modelPath: bundlePath,
          threads: modelMetadata.threads || 4,
          batchSize: 512
        }
      });
      setImportProgress(0.9);

      // Enable provider
      await appModel.aiAssistantModel.setProviderEnabled('local', true);
      setImportProgress(1.0);

      // Refresh model list
      await loadModels();
    } catch (error) {
      console.error('[AIModelSettings] Import failed:', error);
      setLocalError(error instanceof Error ? error.message : 'Failed to import model');
    } finally {
      setImportingFromAsset(false);
      setImportProgress(0);
      setImportingFile(null);
    }
  };

  const handleModelImport = async (file: File) => {
    try {
      if (!appModel?.aiAssistantModel) {
        throw new Error('AI Assistant Model not initialized');
      }

      setImportProgress(0.1);
      const buffer = await file.arrayBuffer();
      setImportProgress(0.5);

      // Create AI contact with the model
      const name = file.name.replace(/\.[^/.]+$/, ""); // Remove file extension
      const { someoneIdHash } = await appModel.aiAssistantModel.createAIContact(
        name, // displayName
        {
          name,
          version: '1.0',
          architecture: 'llama2',
          parameters: 7000000000,
          temperature: 0.7,
          maxTokens: 2048
        }, // modelConfig
        'local' // modelType
      );
      setImportProgress(0.7);

      // Store the model
      await appModel.aiAssistantModel.storeModel(buffer, someoneIdHash);
      setImportProgress(0.9);

      // Update UI
      setImportProgress(1.0);
      setImportStatus('success');
      setTimeout(() => {
        setImportProgress(0);
        setImportStatus(null);
      }, 2000);

    } catch (error) {
      console.error('Failed to import model:', error);
      setImportStatus('error');
      setImportProgress(0);
    }
  };

  if (isLoading) {
    return (
      <View style={localStyles.loadingContainer}>
        <ActivityIndicator size="large" color={paperTheme.colors.primary} />
        <Text style={{ marginTop: 10, color: paperTheme.colors.onSurface }}>
          {t('settings.ai.models.loading')}
        </Text>
      </View>
    );
  }

  if (!modelManager) {
    return (
      <List.Item
        title={
          <Text>
            {t('settings.ai.models.error.noAIModelManager')}
          </Text>
        }
        description={
          <Text>
            {t('settings.ai.models.error.noAIModelManagerDescription')}
          </Text>
        }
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
      console.error('[AIModelSettings] Failed to download model:', err);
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
      console.error('[AIModelSettings] Failed to delete model:', err);
      setLocalError(t('settings.ai.models.error.deleteFailed'));
    }
  };

  return (
    <ScrollView style={localStyles.container}>
      {error && (
        <HelperText type="error" style={localStyles.error}>
          {error}
        </HelperText>
      )}

      <Text variant="bodySmall" style={[localStyles.subsectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.stored')}
      </Text>

      {models.length === 0 ? (
        <List.Item
          title={
            <Text>
              {t('settings.ai.models.noModels')}
            </Text>
          }
          description={
            <Text>
              {t('settings.ai.models.error.noModelsDescription')}
            </Text>
          }
          titleStyle={{ color: paperTheme.colors.onSurfaceVariant }}
        />
      ) : (
        models.map((model) => (
          <List.Item
            key={model.filename}
            title={
              <Text>
                {model.name || 'Unnamed Model'}
              </Text>
            }
            description={
              <Text>
                {`${formatSize(model.size)} • ${formatNumber(model.parameters || 0)} parameters\nLast used: ${new Date(model.lastUsed).toLocaleString()}\nTimes used: ${model.usageCount}`}
              </Text>
            }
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

      <Text variant="bodySmall" style={[localStyles.subsectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.import.title')}
      </Text>

      <List.Item
        title={
          <Text>
            {t('settings.ai.models.import.fromFile')}
          </Text>
        }
        description={
          <Text>
            {importingFile || error || t('settings.ai.models.import.error.noFile')}
          </Text>
        }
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
        title={
          <Text>
            {t('settings.ai.models.import.fromUrl')}
          </Text>
        }
        description={
          <Text>
            {"No model selected yet"}
          </Text>
        }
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

      <List.Item
        title={
          <Text>
            {"Import Bundled Model"}
          </Text>
        }
        description={
          <Text>
            {"Import the DeepSeek Distilled 1.5B model from assets"}
          </Text>
        }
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

      <Text variant="bodySmall" style={[localStyles.subsectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
        {t('settings.ai.models.recommended')}
      </Text>

      {PREDEFINED_MODELS.map((model) => {
        const isInstalled = models.some(m => m.name === model.name);
        return (
          <List.Item
            key={model.id}
            title={
              <Text>
                {model.name}
              </Text>
            }
            description={
              <Text>
                {`${formatSize(model.size)} • ${formatNumber(model.parameters)} parameters\n${model.metadata.description}`}
              </Text>
            }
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
  subsectionTitle: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
    textTransform: 'uppercase',
    fontSize: 12,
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
