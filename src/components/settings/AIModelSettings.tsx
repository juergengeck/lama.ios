/**
 * AIModelSettings Component
 * 
 * Manages AI model storage and settings:
 * - Lists installed models
 * - Shows model details (size, parameters, etc)
 * - Allows deleting models
 * - Shows model usage stats
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform } from 'react-native';
import { Text, List, IconButton, useTheme as usePaperTheme, Surface, TextInput, Appbar, HelperText, Switch, Divider, Dialog, Portal, Button, ProgressBar } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useOne } from '@src/providers/app/OneProvider';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { AppModel } from '@src/models/AppModel';
import { useTheme } from '@src/providers/app/AppTheme';
import { useNavigation } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { LLMManager } from '@src/models/ai/LLMManager';
import type { LLMDefinition } from '@src/types/llm';
import type { LLM } from '@src/types/llm';
import { useInstance } from '@src/providers/app/useInstance';
import type { AIMetadata } from '../../@OneObjectInterfaces';
import AIAssistantModel from '@src/models/AIAssistantModel';
import { LLMRecipe } from '@src/recipes/llm';

// Types
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';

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
  const { t: tButtons } = useTranslation('buttons');
  const { theme, isLoading: themeLoading } = useTheme();
  const paperTheme = usePaperTheme();
  const navigation = useNavigation();
  const { model, isInitializing } = useOne();
  const appModel = model as unknown as AppModel;
  const { styles: themedStyles } = useTheme();

  // Simple state without complex nested objects
  const [models, setModels] = useState<LLM[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [importing, setImporting] = useState({
    active: false,
    file: null as string | null,
    progress: 0,
    status: null as string | null
  });
  const [urlDialog, setUrlDialog] = useState({
    visible: false,
    url: ''
  });

  // Load models on mount and when they change
  useEffect(() => {
    // Only try to load models if initialization is complete
    if (!isInitializing) {
      loadModels();
    }
    
    // Set up listener for model updates
    const setupListener = async () => {
      try {
        if (!appModel || isInitializing) return;
        
        try {
          const manager = appModel.getModelManager();
          const unsubscribe = manager.onModelsUpdated.listen(async () => {
            console.log('[AIModelSettings] Models updated, refreshing list');
            await loadModels();
          });
          
          return () => {
            unsubscribe();
          };
        } catch (err) {
          console.warn('[AIModelSettings] Error setting up model update listener:', err);
        }
      } catch (err) {
        console.error('[AIModelSettings] Error setting up model update listener:', err);
      }
    };
    
    const cleanup = setupListener();
    return () => {
      if (cleanup && typeof cleanup.then === 'function') {
        cleanup.then(fn => fn && fn());
      }
    };
  }, [appModel, isInitializing]);

  // Effect to retry loading models when initialization completes
  useEffect(() => {
    if (!isInitializing && appModel) {
      loadModels();
    }
  }, [isInitializing, appModel]);

  const loadModels = async () => {
    // If still initializing, don't try to load models yet
    if (isInitializing) {
      console.log('[AIModelSettings] Still initializing, skipping loadModels');
      return;
    }

    setLoading(true);
    setError(undefined);
    
    try {
      if (!appModel) {
        console.warn('[AIModelSettings] App model not available, will retry when initialized');
        setLoading(false);
        return;
      }

      let manager;
      try {
        manager = appModel.getModelManager();
      } catch (e) {
        console.warn('[AIModelSettings] Failed to get model manager, will retry when initialized:', e);
        setLoading(false);
        return;
      }

      const modelList = await manager.listModels();
      setModels(modelList);
    } catch (err) {
      console.error('[AIModelSettings] Error loading models:', err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (modelId: string) => {
    try {
      setLoading(true);
      setError(undefined);
      
      const manager = appModel.getModelManager();
      await manager.deleteModel(modelId);
      
      // Reload models after deletion
      await loadModels();
    } catch (err) {
      console.error('[AIModelSettings] Delete failed:', err);
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleFileImport = async () => {
    try {
      setImporting({
        ...importing,
        active: true,
        status: 'Selecting file...'
      });
      
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true
      });
      
      if (result.canceled) {
        setImporting({
          ...importing,
          active: false
        });
        return;
      }
      
      const file = result.assets[0];
      
      // Extract the original filename from the URI if possible
      const originalFilename = file.name;
      console.log(`[AIModelSettings] Selected file: ${originalFilename}`);
      
      setImporting({
        ...importing,
        file: originalFilename,
        status: 'Importing model...',
        progress: 0.1
      });
      
      const manager = appModel.getModelManager();
      
      // Make sure to include all required fields when importing
      // Most importantly, pass the original filename to ensure it's preserved
      const importedModel = await manager.importFromFile(file.uri, {
        name: originalFilename.replace(/\.(bin|gguf)$/, ''),
        filename: originalFilename, // This is critical - pass the original filename
        active: false,
        deleted: false,
        creator: 'user'
      });
      
      console.log('[AIModelSettings] Model imported successfully:', {
        name: importedModel.name,
        active: importedModel.active,
        $type$: importedModel.$type$,
        filename: importedModel.filename
      });
      
      setImporting({
        ...importing,
        status: 'Setting up AI assistant...',
        progress: 0.7
      });
      
      try {
        const aiAssistantModel = appModel.getAIAssistantModel();
        await aiAssistantModel.setupAIAssistant(importedModel);
        await aiAssistantModel.initializeAITopics();
        
        Alert.alert(
          'Success',
          `${t('settings.ai.models.import.success')} ${t('settings.ai.contact.created')}`
        );
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        
        if (aiError instanceof Error && aiError.message.includes('JournalEntry')) {
          try {
            const aiAssistantModel = appModel.getAIAssistantModel();
            await aiAssistantModel.initializeAITopics();
            
            Alert.alert(
              'Success',
              `${t('settings.ai.models.import.success')} ${t('settings.ai.contact.partialSetup', { 
                defaultValue: 'AI Contact was set up, but journal entry creation failed. The model should still be usable.' 
              })}`
            );
          } catch (topicError) {
            Alert.alert(
              t('common:warning', { defaultValue: 'Warning' }),
              t('settings.ai.contact.setupFailed', { 
                defaultValue: 'Model was imported but setting up the AI contact failed. You may need to create a contact manually.' 
              })
            );
          }
        } else {
          Alert.alert(
            t('common:warning', { defaultValue: 'Warning' }),
            t('settings.ai.contact.setupFailed', { 
              defaultValue: 'Model was imported but setting up the AI contact failed. You may need to create a contact manually.' 
            })
          );
        }
      }
      
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
      
      await loadModels();
    } catch (err) {
      console.error('[AIModelSettings] Import failed:', err);
      setError(err instanceof Error ? err.message : String(err));
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
    }
  };

  const handleUrlImport = async (url: string) => {
    if (!url) return;
    
    setUrlDialog({
      ...urlDialog,
      visible: false
    });
    
    setImporting({
      active: true,
      file: null,
      status: 'Downloading model...',
      progress: 0.05
    });
    
    try {
      const manager = appModel.getModelManager();
      const importedModelDef = await manager.importFromUrl(url);
      
      setImporting({
        ...importing,
        status: 'Setting up AI assistant...',
        progress: 0.7
      });
      
      // Get AI assistant model to access owner personId
      const aiAssistantModel = appModel.getAIAssistantModel();
      
      // Convert LLMDefinition to LLM format for the AI assistant
      const importedModel: LLM = {
        $type$: 'LLM',
        name: importedModelDef.name,
        filename: importedModelDef.metadata.filename || 'model.gguf',
        modelType: 'local',
        deleted: false,
        active: false,  // Explicitly set as required by validation
        creator: 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        size: importedModelDef.size,
        capabilities: importedModelDef.capabilities,
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: aiAssistantModel.ownerPersonId,
        architecture: importedModelDef.architecture,
        contextLength: importedModelDef.metadata.contextLength || 2048,
        threads: importedModelDef.metadata.threads || 4,
        // Convert parameters to object format as required by LLM interface
        parameters: {
          temperature: 0.7,
          maxTokens: 2048,
          threads: importedModelDef.metadata.threads || 4,
          contextSize: importedModelDef.metadata.contextLength || 2048,
        },
        quantization: importedModelDef.metadata.quantization || 'unknown',
        localModel: {
          path: importedModelDef.metadata.path || '',
          loaded: false
        }
      };
      
      try {
        await aiAssistantModel.setupAIAssistant(importedModel);
        await aiAssistantModel.initializeAITopics();
        
        Alert.alert(
          'Success',
          `${t('settings.ai.models.import.success')} ${t('settings.ai.contact.created')}`
        );
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        
        if (aiError instanceof Error && aiError.message.includes('JournalEntry')) {
          try {
            await aiAssistantModel.initializeAITopics();
            
            Alert.alert(
              'Success',
              `${t('settings.ai.models.import.success')} ${t('settings.ai.contact.partialSetup', { 
                defaultValue: 'AI Contact was set up, but journal entry creation failed. The model should still be usable.' 
              })}`
            );
          } catch (topicError) {
            Alert.alert(
              t('common:warning', { defaultValue: 'Warning' }),
              t('settings.ai.contact.setupFailed', { 
                defaultValue: 'Model was imported but setting up the AI contact failed. You may need to create a contact manually.' 
              })
            );
          }
        } else {
          Alert.alert(
            t('common:warning', { defaultValue: 'Warning' }),
            t('settings.ai.contact.setupFailed', { 
              defaultValue: 'Model was imported but setting up the AI contact failed. You may need to create a contact manually.' 
            })
          );
        }
      }
      
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
      
      await loadModels();
    } catch (err) {
      console.error('[AIModelSettings] URL import error:', err);
      setError(err instanceof Error ? err.message : String(err));
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
    }
  };

  return (
    <>
      {/* Import Options Section */}
      <List.Subheader>{t('settings.ai.models.importModel', { defaultValue: 'Import Model' })}</List.Subheader>
      
      <List.Item
        title={t('settings.ai.models.importFromFile', { defaultValue: 'Import from File' })}
        description={t('settings.ai.models.importFromFileDescription', { defaultValue: 'Select a model file' })}
        style={themedStyles.settingsItem}
        right={props => <List.Icon {...props} icon="file" />}
        onPress={handleFileImport}
        disabled={loading || importing.active}
      />
      
      <List.Item
        title={t('settings.ai.models.importFromUrl', { defaultValue: 'Import from URL' })}
        description={t('settings.ai.models.importFromUrlDescription', { defaultValue: 'Import from Hugging Face or direct URL' })}
        style={themedStyles.settingsItem}
        right={props => <List.Icon {...props} icon="link" />}
        onPress={() => setUrlDialog({ ...urlDialog, visible: true })}
        disabled={loading || importing.active}
      />

      <Divider style={{ marginVertical: 8 }} />
      
      {/* Installed Models Section */}
      <List.Subheader>{t('settings.ai.models.installedModels', { defaultValue: 'Installed Models' })}</List.Subheader>
      
      {(loading || parentLoading || isInitializing) && (
        <View style={{ padding: 16, alignItems: 'center' }}>
          <ActivityIndicator size="small" />
          <Text style={{ marginTop: 8 }}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
        </View>
      )}
      
      {!loading && !parentLoading && !isInitializing && (error || parentError) && (
        <View style={{ padding: 16, backgroundColor: '#ffeeee', marginHorizontal: 16, borderRadius: 8, marginBottom: 16 }}>
          <Text style={{ color: paperTheme.colors.error }}>{error || parentError || t('common.error', { defaultValue: 'An error occurred' })}</Text>
          <Text style={{ marginTop: 8, fontSize: 12, color: paperTheme.colors.error }}>
            {t('settings.ai.models.errorDescription', { defaultValue: 'Could not load models. Please try again.' })}
          </Text>
        </View>
      )}
      
      {!loading && !parentLoading && !isInitializing && !error && !parentError && models.length === 0 && (
        <List.Item
          title={t('settings.ai.models.noModelsTitle', { defaultValue: 'No Models' })}
          description={t('settings.ai.models.noModelsDescription', { defaultValue: 'Import a model to get started.' })}
          style={[themedStyles.settingsItem, themedStyles.settingsItemLast]}
        />
      )}
      
      {!loading && !parentLoading && !isInitializing && !error && !parentError && models.map((model, index, array) => (
        <List.Item
          key={model.$versionHash$ || model.filename || Math.random().toString()}
          title={model.name}
          description={`${formatSize(model.size)} • ${formatNumber(model.threads || 0)} params`}
          style={[
            themedStyles.settingsItem,
            index === array.length - 1 ? themedStyles.settingsItemLast : null
          ]}
          right={props => (
            <IconButton
              {...props}
              icon="trash-can-outline"
              iconColor={paperTheme.colors.error}
              onPress={() => setConfirmDelete(model.$versionHash$ || model.filename || model.name)}
              disabled={loading || importing.active}
            />
          )}
        />
      ))}

      {/* URL Import Dialog */}
      <Portal>
        <Dialog 
          visible={urlDialog.visible} 
          onDismiss={() => setUrlDialog({ ...urlDialog, visible: false })}
          style={{ borderRadius: 14 }} // iOS alert standard corner radius
        >
          <Dialog.Title>{t('settings.ai.models.importFromUrl', { defaultValue: 'Import from URL' })}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label={t('settings.ai.models.modelUrl', { defaultValue: 'Model URL' })}
              value={urlDialog.url}
              onChangeText={(text) => setUrlDialog({ ...urlDialog, url: text })}
              autoCapitalize="none"
              autoCorrect={false}
              disabled={importing.active}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setUrlDialog({ ...urlDialog, visible: false })}>
              {tButtons('common.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button 
              onPress={() => handleUrlImport(urlDialog.url)}
              loading={importing.active}
              disabled={!urlDialog.url || importing.active}
            >
              {tButtons('common.import', { defaultValue: 'Import' })}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      {/* Delete Confirmation */}
      <Portal>
        <Dialog 
          visible={!!confirmDelete} 
          onDismiss={() => setConfirmDelete(null)}
          style={{ borderRadius: 14 }} // iOS alert standard corner radius
        >
          <Dialog.Title>{t('settings.ai.models.deleteConfirmTitle', { defaultValue: 'Delete Model' })}</Dialog.Title>
          <Dialog.Content>
            <Text>{t('settings.ai.models.deleteConfirmMessage', { defaultValue: 'Are you sure you want to delete this model?' })}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmDelete(null)}>
              {tButtons('common.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button 
              onPress={() => confirmDelete && handleDelete(confirmDelete)}
              loading={loading}
              disabled={loading}
              textColor={paperTheme.colors.error}
            >
              {tButtons('common.delete', { defaultValue: 'Delete' })}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

// Only keep styles specific to this component that don't exist in the theme
const styles = StyleSheet.create({
  errorContainer: {
    padding: 16,
    backgroundColor: 'rgba(255, 0, 0, 0.1)',
    borderRadius: 8,
    marginVertical: 8,
  },
  error: {
    color: 'red',
  },
  loadingContainer: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
}); 
