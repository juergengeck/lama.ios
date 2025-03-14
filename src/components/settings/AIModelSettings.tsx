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
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform, FlatList } from 'react-native';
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
import Slider from '@react-native-community/slider';
import { createPersonIfNotExist } from '@refinio/one.models/lib/misc/person.js';
import { useLLMSettings } from '@src/hooks/ai/useLLMSettings';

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
  
  // Add the LLM settings hook
  const { 
    globalSettings, 
    models: settingsModels,
    loading: settingsLoading, 
    error: settingsError,
    updateGlobalSettings,
    updateModelSettings,
    applyGlobalSettingsToAllModels
  } = useLLMSettings();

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

  // Add state for settings
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [enableAutoSummary, setEnableAutoSummary] = useState(false);
  const [enableAutoResponse, setEnableAutoResponse] = useState(false);
  
  // Update local state from globalSettings when they load
  useEffect(() => {
    if (globalSettings) {
      setTemperature(globalSettings.temperature);
      setMaxTokens(globalSettings.maxTokens);
      setEnableAutoSummary(globalSettings.enableAutoSummary);
      setEnableAutoResponse(globalSettings.enableAutoResponse);
    }
  }, [globalSettings]);
  
  // Save settings when they change
  const saveSettings = useCallback(async () => {
    try {
      if (!globalSettings) return;
      
      await updateGlobalSettings({
        temperature,
        maxTokens,
        enableAutoSummary,
        enableAutoResponse
      });
      
      console.log('[AIModelSettings] Settings saved successfully');
    } catch (err) {
      console.error('[AIModelSettings] Error saving settings:', err);
    }
  }, [globalSettings, updateGlobalSettings, temperature, maxTokens, enableAutoSummary, enableAutoResponse]);
  
  // Save model-specific settings
  const saveModelSettings = useCallback(async (modelId: string, settings: {
    temperature?: number;
    maxTokens?: number;
    threads?: number;
    batchSize?: number;
    contextSize?: number;
  }) => {
    try {
      await updateModelSettings(modelId, settings);
      console.log(`[AIModelSettings] Model settings saved for ${modelId}`);
    } catch (err) {
      console.error(`[AIModelSettings] Error saving model settings for ${modelId}:`, err);
    }
  }, [updateModelSettings]);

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
      console.log('[AIModelSettings] Starting file import process');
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
        console.log('[AIModelSettings] File selection canceled by user');
        setImporting({
          ...importing,
          active: false
        });
        return;
      }
      
      const file = result.assets[0];
      
      // Extract the original filename from the URI if possible
      const originalFilename = file.name;
      console.log(`[AIModelSettings] Selected file: ${originalFilename}, URI: ${file.uri}`);
      
      // First check if the app model is available
      if (!appModel) {
        console.error('[AIModelSettings] App model not available for import');
        throw new Error('App initialization not complete. Please try again later.');
      }
      
      // Check if the model manager is ready before proceeding
      let manager;
      try {
        manager = appModel.getModelManager();
      } catch (e) {
        console.error('[AIModelSettings] Model manager not initialized:', e);
        
        // Instead of failing immediately, wait for the model manager to be ready if possible
        if (appModel.onModelManagerReady) {
          console.log('[AIModelSettings] Waiting for model manager to be ready...');
          try {
            await new Promise<void>((resolve, reject) => {
              // Set a timeout to avoid hanging indefinitely
              const timeout = setTimeout(() => {
                reject(new Error('Timeout waiting for model manager'));
              }, 5000);
              
              // Use a separate variable to track if we should still resolve
              let shouldResolve = true;
              
              // Listen for the model manager ready event
              try {
                appModel.onModelManagerReady.listen(() => {
                  if (shouldResolve) {
                    clearTimeout(timeout);
                    shouldResolve = false;
                    resolve();
                  }
                });
              } catch (e) {
                console.error('[AIModelSettings] Error setting up model manager listener:', e);
                clearTimeout(timeout);
                reject(new Error('Failed to listen for model manager ready event'));
              }
            });
            
            // Try again after waiting
            manager = appModel.getModelManager();
            console.log('[AIModelSettings] Model manager is now ready');
          } catch (waitError) {
            console.error('[AIModelSettings] Failed while waiting for model manager:', waitError);
            throw new Error('Model manager initialization failed. Please restart the app and try again.');
          }
        } else {
          throw new Error('Model manager not available. Please restart the app and try again.');
        }
      }
      
      setImporting({
        ...importing,
        file: originalFilename,
        status: 'Importing model...',
        progress: 0.1
      });
      
      console.log('[AIModelSettings] Got model manager, starting import');
      
      // Make sure to include all required fields when importing
      // Most importantly, pass the original filename to ensure it's preserved
      const importOptions = {
        name: originalFilename.replace(/\.(bin|gguf)$/, ''),
        filename: originalFilename, // This is critical - pass the original filename
        active: false,
        deleted: false,
        creator: 'user'
      };
      console.log('[AIModelSettings] Import options:', importOptions);
      
      const importedModel = await manager.importFromFile(file.uri, importOptions);
      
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
        // Get the AI assistant model from the app model
        const aiAssistantModel = appModel.aiAssistantModel;
        console.log('[AIModelSettings] Got AI assistant model, creating AI contact');
        
        // Create an AI contact for this model
        const displayName = importedModel.name;
        const personEmail = `ai-${displayName.toLowerCase().replace(/\s+/g, '-')}@lama.ai`;
        console.log(`[AIModelSettings] Creating person with email: ${personEmail}`);
        
        // Create a person for this AI using the utility function
        const result = await createPersonIfNotExist(personEmail);
        const aiPersonId = result.personId;
        console.log(`[AIModelSettings] Person created with ID: ${aiPersonId}`);
        
        // Prepare AI metadata
        const aiMetadata = {
          id: importedModel.name,
          name: importedModel.name,
          type: importedModel.modelType,
          provider: importedModel.provider || 'lama'
        };
        console.log('[AIModelSettings] AI metadata:', aiMetadata);
        
        // Setup the AI contact
        console.log(`[AIModelSettings] Setting up AI contact with personId: ${aiPersonId}, name: ${displayName}`);
        await aiAssistantModel.createAIContact(
          {
            displayName: displayName,
            personId: aiPersonId,
            llmData: {
              name: importedModel.name,
              type: importedModel.modelType,
              provider: importedModel.provider || 'lama'
            }
          },
          appModel
        );
        
        console.log('[AIModelSettings] AI contact setup completed successfully');
        
        Alert.alert(
          t('ai.importSuccess'),
          t('ai.importSuccessMessage', { name: importedModel.name })
        );
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            (aiError instanceof Error ? aiError.message : String(aiError))
        );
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
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      setError(err instanceof Error ? err.message : String(err));
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
      
      // Show error to user
      Alert.alert(
        t('ai.importError', { defaultValue: 'Import Error' }),
        t('ai.importErrorMessage', { defaultValue: 'Failed to import model: ' }) + 
          (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const handleUrlImport = async (url: string) => {
    if (!url) return;
    
    setUrlDialog({
      ...urlDialog,
      visible: false
    });
    
    console.log(`[AIModelSettings] Starting URL import from: ${url}`);
    
    setImporting({
      active: true,
      file: null,
      status: 'Downloading model...',
      progress: 0.05
    });
    
    try {
      const manager = appModel.getModelManager();
      console.log('[AIModelSettings] Got model manager, starting URL import');
      
      const importedModelDef = await manager.importFromUrl(url);
      console.log('[AIModelSettings] Model definition imported:', importedModelDef);
      
      setImporting({
        ...importing,
        status: 'Setting up AI assistant...',
        progress: 0.7
      });
      
      // Get AI assistant model to access owner personId
      const aiAssistantModel = appModel.getAIAssistantModel();
      console.log('[AIModelSettings] Got AI assistant model');
      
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
      
      console.log('[AIModelSettings] Created LLM object:', {
        name: importedModel.name,
        filename: importedModel.filename,
        modelType: importedModel.modelType,
        size: importedModel.size
      });
      
      try {
        // Get the AI assistant model from the app model
        const aiAssistantModel = appModel.aiAssistantModel;
        console.log('[AIModelSettings] Got AI assistant model, creating AI contact');
        
        // Create an AI contact for this model
        const displayName = importedModel.name;
        const personEmail = `ai-${displayName.toLowerCase().replace(/\s+/g, '-')}@lama.ai`;
        console.log(`[AIModelSettings] Creating person with email: ${personEmail}`);
        
        // Create a person for this AI using the utility function
        const result = await createPersonIfNotExist(personEmail);
        const aiPersonId = result.personId;
        console.log(`[AIModelSettings] Person created with ID: ${aiPersonId}`);
        
        // Prepare AI metadata
        const aiMetadata = {
          id: importedModel.name,
          name: importedModel.name,
          type: importedModel.modelType,
          provider: importedModel.provider || 'lama'
        };
        console.log('[AIModelSettings] AI metadata:', aiMetadata);
        
        // Setup the AI contact
        console.log(`[AIModelSettings] Setting up AI contact with personId: ${aiPersonId}, name: ${displayName}`);
        await aiAssistantModel.createAIContact(
          {
            displayName: displayName,
            personId: aiPersonId,
            llmData: {
              name: importedModel.name,
              type: importedModel.modelType,
              provider: importedModel.provider || 'lama'
            }
          },
          appModel
        );
        
        console.log('[AIModelSettings] AI contact setup completed successfully');
        
        Alert.alert(
          t('ai.importSuccess'),
          t('ai.importSuccessMessage', { name: importedModel.name })
        );
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            (aiError instanceof Error ? aiError.message : String(aiError))
        );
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
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      setError(err instanceof Error ? err.message : String(err));
      setImporting({
        active: false,
        file: null,
        progress: 0,
        status: null
      });
      
      // Show error to user
      Alert.alert(
        t('ai.importError', { defaultValue: 'Import Error' }),
        t('ai.importErrorMessage', { defaultValue: 'Failed to import model: ' }) + 
          (err instanceof Error ? err.message : String(err))
      );
    }
  };

  // Add state to track which models are expanded
  const [expandedModels, setExpandedModels] = useState<Record<string, boolean>>({});
  
  // Update the renderModelItem function to use the expandedModels state
  const renderModelItem = useCallback(({ item }: { item: LLM }) => {
    const isExpanded = expandedModels[item.name] || false;
    
    const toggleExpanded = () => {
      setExpandedModels(prev => ({
        ...prev,
        [item.name]: !isExpanded
      }));
    };
    
    return (
      <List.Accordion
        title={item.name}
        description={`${item.modelType} - ${formatSize(item.size)}`}
        left={props => <List.Icon {...props} icon="brain" />}
        expanded={isExpanded}
        onPress={toggleExpanded}
        style={styles.modelItem}
      >
        <View style={styles.modelDetails}>
          {/* Model details */}
          <Text style={styles.modelDetailText}>
            {t('ai.provider')}: {item.provider || 'Unknown'}
          </Text>
          <Text style={styles.modelDetailText}>
            {t('ai.architecture')}: {item.architecture || 'Unknown'}
          </Text>
          <Text style={styles.modelDetailText}>
            {t('ai.parameters')}: {formatNumber(item.parameters?.contextSize || 0)}
          </Text>
          <Text style={styles.modelDetailText}>
            {t('ai.lastUsed')}: {item.lastUsed || 'Never'}
          </Text>
          
          {/* Model-specific settings */}
          <View style={styles.modelSettings}>
            <Text style={styles.settingTitle}>{t('ai.modelSpecificSettings')}</Text>
            
            <View style={styles.settingRow}>
              <Text>{t('ai.temperature')}</Text>
              <View style={styles.sliderContainer}>
                <Slider
                  value={item.parameters?.temperature || globalSettings?.temperature || 0.7}
                  minimumValue={0}
                  maximumValue={1}
                  step={0.1}
                  onSlidingComplete={(value) => {
                    saveModelSettings(item.name, {
                      temperature: value
                    });
                  }}
                  style={styles.slider}
                />
                <Text style={styles.sliderValue}>
                  {(item.parameters?.temperature || globalSettings?.temperature || 0.7).toFixed(1)}
                </Text>
              </View>
            </View>
            
            <View style={styles.settingRow}>
              <Text>{t('ai.maxTokens')}</Text>
              <View style={styles.sliderContainer}>
                <Slider
                  value={item.parameters?.maxTokens || globalSettings?.maxTokens || 2048}
                  minimumValue={256}
                  maximumValue={4096}
                  step={256}
                  onSlidingComplete={(value) => {
                    saveModelSettings(item.name, {
                      maxTokens: value
                    });
                  }}
                  style={styles.slider}
                />
                <Text style={styles.sliderValue}>
                  {item.parameters?.maxTokens || globalSettings?.maxTokens || 2048}
                </Text>
              </View>
            </View>
            
            {item.modelType === 'local' && (
              <View style={styles.settingRow}>
                <Text>{t('ai.threads')}</Text>
                <View style={styles.sliderContainer}>
                  <Slider
                    value={item.parameters?.threads || item.threads || 4}
                    minimumValue={1}
                    maximumValue={16}
                    step={1}
                    onSlidingComplete={(value) => {
                      saveModelSettings(item.name, {
                        threads: value
                      });
                    }}
                    style={styles.slider}
                  />
                  <Text style={styles.sliderValue}>
                    {item.parameters?.threads || item.threads || 4}
                  </Text>
                </View>
              </View>
            )}
          </View>
          
          {/* Action buttons */}
          <View style={styles.modelActions}>
            <Button
              mode="outlined"
              onPress={() => setConfirmDelete(item.name)}
              icon="delete"
              style={styles.actionButton}
            >
              {tButtons('delete')}
            </Button>
          </View>
        </View>
      </List.Accordion>
    );
  }, [expandedModels, setExpandedModels, saveModelSettings, t, tButtons, globalSettings]);

  // Create styles with the paperTheme
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      padding: 16,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    title: {
      fontSize: 24,
      fontWeight: 'bold',
    },
    section: {
      marginBottom: 16,
      padding: 16,
      borderRadius: 8,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      marginBottom: 16,
    },
    settingRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    sliderContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '60%',
    },
    slider: {
      flex: 1,
    },
    sliderValue: {
      width: 50,
      textAlign: 'right',
    },
    modelSettings: {
      padding: 16,
      backgroundColor: paperTheme.colors.surfaceVariant,
      borderRadius: 8,
      marginTop: 8,
      marginBottom: 8,
    },
    settingTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      marginBottom: 16,
    },
    modelItem: {
      marginBottom: 8,
    },
    modelDetails: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    modelDetailText: {
      flex: 1,
    },
    modelActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    actionButton: {
      marginLeft: 8,
    },
  });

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
      
      {/* Global AI Settings */}
      <Surface style={styles.section}>
        <Text style={styles.sectionTitle}>{t('ai.globalSettings')}</Text>
        
        <View style={styles.settingRow}>
          <Text>{t('ai.temperature')}</Text>
          <View style={styles.sliderContainer}>
            <Slider
              value={temperature}
              minimumValue={0}
              maximumValue={1}
              step={0.1}
              onValueChange={setTemperature}
              onSlidingComplete={() => saveSettings()}
              style={styles.slider}
            />
            <Text style={styles.sliderValue}>{temperature.toFixed(1)}</Text>
          </View>
        </View>
        
        <View style={styles.settingRow}>
          <Text>{t('ai.maxTokens')}</Text>
          <View style={styles.sliderContainer}>
            <Slider
              value={maxTokens}
              minimumValue={256}
              maximumValue={4096}
              step={256}
              onValueChange={setMaxTokens}
              onSlidingComplete={() => saveSettings()}
              style={styles.slider}
            />
            <Text style={styles.sliderValue}>{maxTokens}</Text>
          </View>
        </View>
        
        <View style={styles.settingRow}>
          <Text>{t('ai.enableAutoSummary')}</Text>
          <Switch
            value={enableAutoSummary}
            onValueChange={(value) => {
              setEnableAutoSummary(value);
              saveSettings();
            }}
          />
        </View>
        
        <View style={styles.settingRow}>
          <Text>{t('ai.enableAutoResponse')}</Text>
          <Switch
            value={enableAutoResponse}
            onValueChange={(value) => {
              setEnableAutoResponse(value);
              saveSettings();
            }}
          />
        </View>
      </Surface>
      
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
      
      {!loading && !parentLoading && !isInitializing && !error && !parentError && (
        <View>
          {models.length === 0 ? (
            <View style={{ padding: 16, alignItems: 'center' }}>
              <Text>{t('ai.noModels')}</Text>
            </View>
          ) : (
            models.map(item => (
              <View key={item.name}>
                {renderModelItem({ item })}
              </View>
            ))
          )}
        </View>
      )}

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
