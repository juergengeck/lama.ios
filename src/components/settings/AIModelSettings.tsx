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
import { AppModel } from '@refinio/one.models/lib/models/App.js';
import { useTheme } from '@src/providers/app/AppTheme';
import { useNavigation } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { LLMManager } from '@src/models/ai/LLMManager';
import type { LLMDefinition } from '@src/types/llm';
import type { LLM } from '@refinio/one.models/lib/models/LLM.js';
import { useInstance } from '@src/providers/app/useInstance';
import type { AIMetadata } from '../../@OneObjectInterfaces';
import AIAssistantModel from '@src/models/AIAssistantModel';
import { LLMRecipe } from '@src/recipes/llm';
import Slider from '@react-native-community/slider';
import { createPersonIfNotExist } from '@refinio/one.models/lib/misc/person.js';
import { useLLMSettings } from '@src/hooks/ai/useLLMSettings';
import type { Model as CoreModel } from '@refinio/one.models/lib/models/Model.js';
import { MdAdd, MdDelete, MdError } from 'react-icons/md';
import type { ComponentType } from 'react';
// @ts-ignore
const Card = require('../Card').default as ComponentType<any>;
// @ts-ignore
const AddModelModal = require('./AddModelModal').default as ComponentType<any>;
// @ts-ignore
const { useAppContext } = require('../../contexts/AppContext');
// Define our own getErrorMessage utility function
function getErrorMessage(error: any): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return String(error || 'Unknown error');
}
// Make sure type definitions are imported
import '../../types/app.d.ts';
import '../../types/app-models.d.ts';

// Define BaseModel interface that our Model interface extends
interface BaseModel {
  llmManager: LLMManager;
  getModelManager: () => LLMManager;
  aiAssistantModel: any;
  getAIAssistantModel: () => any;
  onModelManagerReady?: { listen: (callback: () => void) => () => void };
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

// Define extended model interface with AI assistant model
interface Model extends BaseModel {
  getModelManager: () => LLMManager;
  aiModel?: {
    getAvailableModels?: () => Promise<Array<LLM & { contactId?: string; hasContact?: boolean }>>;
  };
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
  const [loading, setLoading] = useState(false);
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
  
  // Track whether we're waiting for models to load after an import
  const [pendingImportCompletion, setPendingImportCompletion] = useState(false);
  const importedModelRef = useRef<string | null>(null);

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
  
  // Effect to handle completion of model imports
  useEffect(() => {
    if (pendingImportCompletion && !loading) {
      console.log('[AIModelSettings] Models list updated after import, pending completion detected, hiding spinner');
      // The models list has been updated and we were waiting for import completion
      setPendingImportCompletion(false);
      importedModelRef.current = null;
      
      // Only hide spinner after models are loaded and the UI is updated
      console.log('[AIModelSettings] Hiding spinner now that models are loaded');
      setImporting(current => ({
        ...current,
        active: false,
        file: null,
        progress: 0,
        status: null
      }));
      console.log('[AIModelSettings] Import process successfully completed, spinner hidden');
    }
  }, [models, loading, pendingImportCompletion]);
  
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
  const loadModels = async () => {
    console.log('[AIModelSettings] Loading AI models');
    setLoading(true);
    setError(undefined);
    
    try {
      // First try to load models from LLM Manager
      let models: Array<LLM & { contactId?: string; hasContact?: boolean }> = [];
      
      try {
        console.log('[AIModelSettings] Fetching models from LLMManager');
        // Use getModelManager() consistently, just like we do in the import function
        if (appModel) {
          const manager = appModel.getModelManager();
          if (!manager) {
            console.error('[AIModelSettings] LLMManager not available');
            throw new Error('LLM Manager not available');
          }
          
          console.log('[AIModelSettings] LLMManager retrieved, calling listModels()');
          const llmModels = await manager.listModels();
          console.log(`[AIModelSettings] Found ${llmModels.length} models from LLMManager:`, 
            llmModels.map((m: LLM) => ({ name: m.name, personId: m.personId })));
          
          if (llmModels.length > 0) {
            // Convert LLM models to extended format
            models = llmModels.map((model: LLM) => ({
              ...model,
              hasContact: false
            }));
          }
        } else {
          console.warn('[AIModelSettings] AppModel is not available, cannot load models');
          throw new Error('App model not available');
        }
      } catch (llmError) {
        console.error('[AIModelSettings] Error loading LLM models:', llmError);
      }
      
      // Then try to get models from AI Assistant Model if available
      try {
        if (appModel && appModel.aiModel && typeof appModel.aiModel.getAvailableModels === 'function') {
          console.log('[AIModelSettings] Fetching models from AIAssistantModel');
          const aiModels = await appModel.aiModel.getAvailableModels();
          console.log(`[AIModelSettings] Found ${aiModels.length} models from AIAssistantModel`);
          
          if (aiModels.length > 0) {
            // Merge models, preferring LLM Manager models for duplicates
            const modelNames = new Set(models.map(m => m.name));
            const modelPersonIds = new Set(models.filter(m => m.personId).map(m => m.personId));
            
            for (const aiModel of aiModels) {
              // Skip if we already have a model with this name or personId
              if (modelNames.has(aiModel.name)) {
                console.log(`[AIModelSettings] Skipping duplicate model by name: ${aiModel.name}`);
                continue;
              }
              
              if (aiModel.personId && modelPersonIds.has(aiModel.personId)) {
                console.log(`[AIModelSettings] Skipping duplicate model by personId: ${aiModel.personId}`);
                continue;
              }
              
              // Skip deleted models
              if (aiModel.deleted) {
                console.log(`[AIModelSettings] Skipping deleted model: ${aiModel.name}`);
                continue;
              }
              
              // Add to our model list
              models.push(aiModel);
            }
          }
        }
      } catch (aiError) {
        console.error('[AIModelSettings] Error loading AI Assistant models:', aiError);
      }
      
      // Sort models by name
      models.sort((a, b) => a.name.localeCompare(b.name));
      
      console.log(`[AIModelSettings] Setting ${models.length} models in state, loading complete`);
      setModels(models);
      
      if (models.length === 0) {
        // If we still don't have models, attempt one more approach - look for models in storage directly
        console.log('[AIModelSettings] No models found, attempting model recovery');
        try {
          if (appModel) {
            const manager = appModel.getModelManager();
            if (manager && typeof manager.recoverModelsFromStorage === 'function') {
              console.log('[AIModelSettings] Calling recoverModelsFromStorage()');
              await manager.recoverModelsFromStorage();
              
              // Try listing models again
              const recoveredModels = await manager.listModels();
              console.log(`[AIModelSettings] Recovery found ${recoveredModels.length} models`);
              
              if (recoveredModels.length > 0) {
                // Set models in state
                setModels(recoveredModels.map((model: LLM) => ({
                  ...model,
                  hasContact: false
                })));
              }
            }
          }
        } catch (recoveryError) {
          console.error('[AIModelSettings] Model recovery attempt failed:', recoveryError);
        }
      }
    } catch (err) {
      console.error('[AIModelSettings] Error loading models:', err);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // Modify the useEffect for loading models to be more explicit about loading states
  useEffect(() => {
    if (isInitializing && appModel) {
      console.log('[AIModelSettings] Effect triggered, loading models once');
      // Set loading to true only when actively loading
      setLoading(true);
      
      // Execute loadModels and handle its completion
      loadModels().finally(() => {
        // Always ensure loading is set to false when done
        setLoading(false);
      });
    }
  }, [isInitializing, appModel]);

  // Set up a listener for model updates
  useEffect(() => {
    if (!appModel || !isInitializing) return;
    
    try {
      // Get the model manager using the proper getter method
      const manager = appModel.getModelManager();
      console.log('[AIModelSettings] Setting up model update listener');
      
      const unsubscribe = manager.onModelsUpdated.listen(() => {
        console.log('[AIModelSettings] Models updated, refreshing list');
        loadModels();
      });
      
      return () => {
        console.log('[AIModelSettings] Cleaning up model update listener');
        unsubscribe();
      };
    } catch (err) {
      console.warn('[AIModelSettings] Error setting up model update listener:', err);
    }
  }, [appModel, isInitializing, loadModels]);

  const handleDelete = async (modelId: string) => {
    try {
      setLoading(true);
      setError(undefined);
      
      console.log(`[AIModelSettings] Deleting model with ID: ${modelId}`);
      
      // Use the consistent approach to get the model manager
      if (!appModel) {
        throw new Error('App model not available');
      }
      
      const manager = appModel.getModelManager();
      if (!manager) {
        throw new Error('LLM Manager not available');
      }
      
      // Delete the model
      await manager.deleteModel(modelId);
      console.log(`[AIModelSettings] Model ${modelId} deleted successfully`);
      
      // Reload models after deletion
      await loadModels();
      
    } catch (err) {
      console.error('[AIModelSettings] Delete failed:', err);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setConfirmDelete(null);
    }
  };

  const handleFileImport = async () => {
    try {
      console.log('[AIModelSettings] Starting file import process');
      setImporting(current => ({
        ...current,
        active: true,
        status: 'Selecting file...',
        progress: 0.1
      }));
      console.log('[AIModelSettings] Set importing active=true for file selection');
      
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true
      });
      
      if (result.canceled) {
        console.log('[AIModelSettings] File selection canceled by user');
        setImporting(current => ({
          ...current,
          active: false
        }));
        console.log('[AIModelSettings] Set importing active=false after cancellation');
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
                const listener = appModel.onModelManagerReady?.listen(() => {
                  if (shouldResolve) {
                    clearTimeout(timeout);
                    shouldResolve = false;
                    resolve();
                  }
                });
                
                if (!listener) {
                  clearTimeout(timeout);
                  reject(new Error('Could not attach model manager ready listener'));
                }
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
      
      setImporting(current => ({
        ...current,
        file: originalFilename,
        status: 'Importing model...',
        progress: 0.3
      }));
      console.log('[AIModelSettings] Updated importing state: Importing model... (0.3)');
      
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
      
      setImporting(current => ({
        ...current,
        status: 'Setting up AI assistant...',
        progress: 0.7
      }));
      console.log('[AIModelSettings] Updated importing state: Setting up AI assistant... (0.7)');
      
      try {
        // Get the AI assistant model from the app model
        const aiAssistantModel = appModel.aiAssistantModel;
        console.log('[AIModelSettings] Got AI assistant model, creating AI contact');
        
        // Create an AI contact for this model
        const displayName = importedModel.name;
        // Generate a properly sanitized email address following the email naming convention
        const modelEmail = `${importedModel.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}@llama.local`;
        console.log(`[AIModelSettings] Creating person with email: ${modelEmail}`);
        
        // Create a person for this AI using the utility function
        const result = await createPersonIfNotExist(modelEmail);
        const aiPersonId = result.personId;
        console.log(`[AIModelSettings] Person created with ID: ${aiPersonId}`);
        
        // Prepare AI metadata
        const aiMetadata = {
          id: importedModel.name,
          name: importedModel.name,
          type: importedModel.modelType || 'local',
          provider: importedModel.provider || 'lama'
        };
        console.log('[AIModelSettings] AI metadata:', aiMetadata);
        
        // Setup the AI contact
        console.log(`[AIModelSettings] Setting up AI contact with name: ${displayName}`);
        await aiAssistantModel.createAIContact(
          {
            displayName: displayName,
            email: modelEmail,
            llmData: {
              model: importedModel.name,
              name: importedModel.name,
              type: importedModel.modelType || 'local',
              provider: importedModel.provider || 'lama',
              parameters: ['temperature', 'maxTokens', 'threads']
            }
          }
        );
        
        console.log('[AIModelSettings] AI contact setup completed successfully');
        
        // Update importing status to show loading models
        console.log('[AIModelSettings] About to update importing state for loading models');
        setImporting(current => ({
          ...current,
          status: 'Updating models list...',
          progress: 0.9
        }));
        console.log('[AIModelSettings] Updated importing state: Updating models list... (0.9)');
        
        // Mark that we're waiting for the models list to update
        importedModelRef.current = importedModel.name;
        setPendingImportCompletion(true);
        
        // Load models - this will now work correctly using the proper manager getter
        console.log('[AIModelSettings] About to call loadModels() with spinner still showing');
        await loadModels();
        console.log('[AIModelSettings] loadModels() completed, waiting for UI update');

        // The spinner will be hidden by the useEffect when models are loaded
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            (aiError instanceof Error ? aiError.message : String(aiError))
        );
        
        // Reset pending state
        setPendingImportCompletion(false);
        importedModelRef.current = null;
        
        // Hide spinner on error
        console.log('[AIModelSettings] Hiding spinner due to AI setup error');
        setImporting(current => ({
          ...current,
          active: false,
          file: null,
          progress: 0,
          status: null
        }));
        
        // Still attempt to load models to show what was imported
        console.log('[AIModelSettings] Attempting to load models after AI setup error');
        await loadModels();
        console.log('[AIModelSettings] Models loaded after AI setup error');
      }
    } catch (err) {
      console.error('[AIModelSettings] Import failed:', err);
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      setError(err instanceof Error ? err.message : String(err));
      console.log('[AIModelSettings] Hiding spinner due to import error');
      setImporting(current => ({
        ...current,
        active: false,
        file: null,
        progress: 0,
        status: null
      }));
      
      // Reset pending state
      setPendingImportCompletion(false);
      importedModelRef.current = null;
      
      // Keep error popup for error conditions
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
    
    setImporting(current => ({
      ...current,
      active: true,
      file: null,
      status: 'Downloading model...',
      progress: 0.05
    }));
    console.log('[AIModelSettings] Set importing active=true for URL download');
    
    try {
      const manager = appModel.getModelManager();
      console.log('[AIModelSettings] Got model manager, starting URL import');
      
      const importedModelDef = await manager.importFromUrl(url);
      console.log('[AIModelSettings] Model definition imported:', importedModelDef);
      
      setImporting(current => ({
        ...current,
        status: 'Setting up AI assistant...',
        progress: 0.7
      }));
      console.log('[AIModelSettings] Updated importing state: Setting up AI assistant... (0.7)');
      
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
        // Generate a properly sanitized email address following the email naming convention
        const modelEmail = `${importedModel.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}@llama.local`;
        console.log(`[AIModelSettings] Creating person with email: ${modelEmail}`);
        
        // Create a person for this AI using the utility function
        const result = await createPersonIfNotExist(modelEmail);
        const aiPersonId = result.personId;
        console.log(`[AIModelSettings] Person created with ID: ${aiPersonId}`);
        
        // Prepare AI metadata
        const aiMetadata = {
          id: importedModel.name,
          name: importedModel.name,
          type: importedModel.modelType || 'local',
          provider: importedModel.provider || 'lama'
        };
        console.log('[AIModelSettings] AI metadata:', aiMetadata);
        
        // Setup the AI contact
        console.log(`[AIModelSettings] Setting up AI contact with name: ${displayName}`);
        await aiAssistantModel.createAIContact(
          {
            displayName: displayName,
            email: modelEmail,
            llmData: {
              model: importedModel.name,
              name: importedModel.name,
              type: importedModel.modelType || 'local',
              provider: importedModel.provider || 'lama',
              parameters: ['temperature', 'maxTokens', 'threads']
            }
          }
        );
        
        console.log('[AIModelSettings] AI contact setup completed successfully');
        
        // Update importing status to show loading models
        console.log('[AIModelSettings] About to update importing state for loading models');
        setImporting(current => ({
          ...current,
          status: 'Updating models list...',
          progress: 0.9
        }));
        console.log('[AIModelSettings] Updated importing state: Updating models list... (0.9)');
        
        // Mark that we're waiting for the models list to update
        importedModelRef.current = importedModel.name;
        setPendingImportCompletion(true);
        
        // Load models - this will now work correctly using the proper manager getter
        console.log('[AIModelSettings] About to call loadModels() with spinner still showing');
        await loadModels();
        console.log('[AIModelSettings] loadModels() completed, waiting for UI update');

        // The spinner will be hidden by the useEffect when models are loaded
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            (aiError instanceof Error ? aiError.message : String(aiError))
        );
        
        // Reset pending state
        setPendingImportCompletion(false);
        importedModelRef.current = null;
        
        // Hide spinner on error
        console.log('[AIModelSettings] Hiding spinner due to AI setup error');
        setImporting(current => ({
          ...current,
          active: false,
          file: null,
          progress: 0,
          status: null
        }));
        
        // Still attempt to load models to show what was imported
        console.log('[AIModelSettings] Attempting to load models after AI setup error');
        await loadModels();
        console.log('[AIModelSettings] Models loaded after AI setup error');
      }
    } catch (err) {
      console.error('[AIModelSettings] URL import error:', err);
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      setError(err instanceof Error ? err.message : String(err));
      console.log('[AIModelSettings] Hiding spinner due to import error');
      setImporting(current => ({
        ...current,
        active: false,
        file: null,
        progress: 0,
        status: null
      }));
      
      // Reset pending state
      setPendingImportCompletion(false);
      importedModelRef.current = null;
      
      // Keep error popup for error conditions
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
        description={`${item.modelType || 'Local'} - ${formatSize(item.size || 0)}`}
        left={props => <List.Icon {...props} icon="brain" />}
        expanded={isExpanded}
        onPress={toggleExpanded}
        style={styles.modelItem}
      >
        <View style={styles.modelDetails}>
          {/* Model details */}
          <View style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: 'bold', marginBottom: 12, color: paperTheme.colors.primary }}>
              {t('settings.ai.models.details', { defaultValue: 'Model Details' })}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ flex: 1 }}>{t('settings.ai.provider', { defaultValue: 'Provider' })}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{item.provider || 'Unknown'}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ flex: 1 }}>{t('settings.ai.architecture', { defaultValue: 'Architecture' })}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{item.architecture || 'Unknown'}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ flex: 1 }}>{t('settings.ai.parametersTitle', { defaultValue: 'Parameters' })}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{formatNumber(item.parameters?.contextSize || 0)}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ flex: 1 }}>{t('settings.ai.lastUsed', { defaultValue: 'Last Used' })}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{item.lastUsed || 'Never'}</Text>
            </View>
          </View>
          
          {/* Model-specific settings */}
          <View style={styles.modelSettings}>
            <Text style={styles.settingTitle}>{t('settings.ai.modelSpecificSettings', { defaultValue: 'Model-Specific Settings' })}</Text>
            
            <View style={styles.settingRow}>
              <Text>{t('settings.ai.temperatureTitle', { defaultValue: 'Temperature' })}</Text>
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
              <Text>{t('settings.ai.maxTokensTitle', { defaultValue: 'Max Tokens' })}</Text>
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
              <View style={[styles.settingRow, { marginBottom: 0 }]}>
                <Text>{t('settings.ai.threadsTitle', { defaultValue: 'Threads' })}</Text>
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
  }, [expandedModels, setExpandedModels, saveModelSettings, t, tButtons, globalSettings, paperTheme.colors.primary]);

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
      marginBottom: 24,
      padding: 16,
      borderRadius: 12,
      elevation: 2,
      shadowColor: paperTheme.dark ? '#000' : '#333',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.2,
      shadowRadius: 2,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      marginBottom: 20,
      color: paperTheme.colors.primary,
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
      marginTop: 12,
      marginBottom: 12,
    },
    settingTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      marginBottom: 16,
      color: paperTheme.colors.primary,
    },
    modelItem: {
      marginBottom: 8,
      backgroundColor: paperTheme.colors.surface,
      borderRadius: 8,
      overflow: 'hidden',
    },
    modelDetails: {
      flexDirection: 'column',
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    modelDetailText: {
      marginBottom: 8,
    },
    modelActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 8,
    },
    actionButton: {
      marginLeft: 8,
    },
    sectionHeader: {
      fontSize: 16,
      fontWeight: 'bold',
      color: paperTheme.colors.primary,
      marginTop: 8,
      marginBottom: 8,
      paddingHorizontal: 16,
    },
    divider: {
      marginVertical: 16,
    },
    emptyStateContainer: {
      padding: 16,
      alignItems: 'center',
      backgroundColor: paperTheme.colors.surface,
      borderRadius: 8,
      marginHorizontal: 16,
      marginBottom: 16,
    },
    emptyStateText: {
      textAlign: 'center',
      color: paperTheme.colors.onSurface,
    }
  });

  return (
    <ScrollView style={{ flex: 1 }}>
      {/* Global AI Settings */}
      <Text style={styles.sectionHeader}>{t('settings.ai.title', { defaultValue: 'AI SETTINGS' }).toUpperCase()}</Text>
      <Surface style={styles.section}>
        <Text style={styles.sectionTitle}>{t('settings.ai.globalSettings', { defaultValue: 'Global Settings' })}</Text>
        
        <View style={styles.settingRow}>
          <Text>{t('settings.ai.temperatureTitle', { defaultValue: 'Temperature' })}</Text>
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
          <Text>{t('settings.ai.maxTokensTitle', { defaultValue: 'Max Tokens' })}</Text>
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
          <Text>{t('settings.ai.autoSummary', { defaultValue: 'Auto Summary' })}</Text>
          <Switch
            value={enableAutoSummary}
            onValueChange={(value) => {
              setEnableAutoSummary(value);
              saveSettings();
            }}
          />
        </View>
        
        <View style={[styles.settingRow, { marginBottom: 0 }]}>
          <Text>{t('settings.ai.autoResponse', { defaultValue: 'Auto Response' })}</Text>
          <Switch
            value={enableAutoResponse}
            onValueChange={(value) => {
              setEnableAutoResponse(value);
              saveSettings();
            }}
          />
        </View>
      </Surface>
      
      <Divider style={styles.divider} />
      
      {/* Import Options Section */}
      <Text style={styles.sectionHeader}>{t('settings.ai.models.import.title', { defaultValue: 'IMPORT MODEL' }).toUpperCase()}</Text>
      
      <Surface style={[styles.section, { marginBottom: 16 }]}>
        <List.Item
          title={t('settings.ai.models.importFromFile', { defaultValue: 'Import from File' })}
          description={importing.active ? importing.status || t('common.importing', { defaultValue: 'Importing...' }) : t('settings.ai.models.importFromFileDescription', { defaultValue: 'Select a model file' })}
          style={{ paddingVertical: 8 }}
          right={props => importing.active ? 
            <ActivityIndicator {...props} size="small" /> : 
            <List.Icon {...props} icon="file" />
          }
          onPress={handleFileImport}
          disabled={loading || importing.active}
        />
        
        <Divider />
        
        <List.Item
          title={t('settings.ai.models.importFromUrl', { defaultValue: 'Import from URL' })}
          description={t('settings.ai.models.importFromUrlDescription', { defaultValue: 'Import from Hugging Face or direct URL' })}
          style={{ paddingVertical: 8 }}
          right={props => <List.Icon {...props} icon="link" />}
          onPress={() => setUrlDialog({ ...urlDialog, visible: true })}
          disabled={loading || importing.active}
        />
      </Surface>
      
      <Divider style={styles.divider} />
      
      {/* Installed Models Section */}
      <Text style={styles.sectionHeader}>{t('settings.ai.models.installed', { defaultValue: 'INSTALLED MODELS' }).toUpperCase()}</Text>
      
      {/* Show loading indicator only when actively loading, not on init */}
      {loading && (
        <Surface style={[styles.section, { alignItems: 'center' }]}>
          <ActivityIndicator size="small" />
          <Text style={{ marginTop: 8 }}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
        </Surface>
      )}
      
      {!loading && (error || parentError) && (
        <Surface style={[styles.section, { backgroundColor: '#ffeeee' }]}>
          <Text style={{ color: paperTheme.colors.error }}>{error || parentError || t('common.error', { defaultValue: 'An error occurred' })}</Text>
          <Text style={{ marginTop: 8, fontSize: 12, color: paperTheme.colors.error }}>
            {t('settings.ai.models.errorDescription', { defaultValue: 'Could not load models. Please try again.' })}
          </Text>
        </Surface>
      )}
      
      {!loading && !error && !parentError && models.length === 0 && (
        <Surface style={styles.section}>
          <View style={styles.emptyStateContainer}>
            <Text style={styles.emptyStateText}>{t('settings.ai.models.noModelsTitle', { defaultValue: 'No Models' })}</Text>
            <Text style={[styles.emptyStateText, { marginTop: 8, opacity: 0.7 }]}>
              {t('settings.ai.models.noModelsDescription', { defaultValue: 'Import a model to get started.' })}
            </Text>
          </View>
        </Surface>
      )}
      
      {!loading && !error && !parentError && models.length > 0 && (
        <Surface style={styles.section}>
          {models.map(item => (
            <View key={item.name} style={{ marginBottom: 8 }}>
              {renderModelItem({ item })}
            </View>
          ))}
        </Surface>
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
    </ScrollView>
  );
} 
