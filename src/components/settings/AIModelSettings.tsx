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
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform, FlatList, AppState } from 'react-native';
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
import { useLLMSettings } from '@src/hooks/ai/useLLMSettings';
import type { Model as CoreModel } from '@refinio/one.models/lib/models/Model.js';
import { MdAdd, MdDelete, MdError } from 'react-icons/md';
import type { ComponentType } from 'react';
import { normalizeEmailOrModelName, createContact } from '@src/utils/contactUtils';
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
/**
 * Format a file size in bytes to a human-readable format
 */
function formatSize(bytes: number): string {
  if (bytes === 0 || bytes === undefined || bytes === null) return '0 B';
  
  // Log for debugging
  console.log(`[AIModelSettings] Formatting size: ${bytes} bytes`);
  
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  
  // Make sure i doesn't exceed the units array bounds
  const unitIndex = Math.min(i, units.length - 1);
  
  // Convert to the appropriate unit and round to 1 decimal place if greater than B
  const sizeInUnit = bytes / Math.pow(1024, unitIndex);
  const formattedSize = unitIndex === 0 ? 
    Math.round(sizeInUnit).toString() : 
    sizeInUnit.toFixed(1);
  
  console.log(`[AIModelSettings] Formatted size: ${formattedSize} ${units[unitIndex]}`);
  return `${formattedSize} ${units[unitIndex]}`;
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

  // Component state declarations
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
  
  // Track if we're waiting for models to load after an import
  const [pendingImportCompletion, setPendingImportCompletion] = useState(false);
  const importedModelRef = useRef<string | null>(null);

  // Create a ref to track the loading state between renders
  const loadingStateRef = useRef({
    lastLoadTime: 0,
    isLoading: false
  });
  
  // Track if we've already attempted to recover models
  const hasAttemptedRecoveryRef = useRef(false);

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
  const loadModels = useCallback(async () => {
    console.log('[AIModelSettings] Loading AI models');
    setLoading(true);
    loadingStateRef.current.isLoading = true;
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
          
          // Diagnostic logging for debugging LLM-Person-Someone relationships
          console.log("======= LLM DIAGNOSTIC LOG =======");
          for (const llm of llmModels) {
            console.log(`LLM: ${llm.name}`);
            console.log(`  - LLM ID: ${llm.$versionHash$ || '<unknown>'}`);
            console.log(`  - Person ID: ${llm.personId || '<none>'}`);
            
            // Check for Someone references
            if (llm.personId && appModel.getModelManager()) {
              try {
                // Get the leuteModel instance safely through the instance property
                const instance = (appModel as any).instance;
                const leuteModel = instance?.leuteModel;
                
                if (!leuteModel) {
                  console.log(`  - No leuteModel available for Someone lookup`);
                  continue;
                }
                
                const someone = await leuteModel.getSomeone(llm.personId);
                console.log(`  - Someone reference: ${someone ? 'EXISTS' : 'MISSING'}`);
                if (someone) {
                  console.log(`    - Someone ID: ${someone.idHash}`);
                  
                  // Check contacts list for this Someone
                  const contacts = await leuteModel.others();
                  console.log(`    - Checking ${contacts.length} contacts for this Person ID...`);
                  
                  // Find all Someones with this Person ID
                  const matchingSomeones = [];
                  for (const contact of contacts) {
                    try {
                      const contactPersonId = typeof contact.mainIdentity === 'function' 
                        ? await contact.mainIdentity() 
                        : contact.personId;
                      
                      if (contactPersonId && contactPersonId.toString() === llm.personId.toString()) {
                        matchingSomeones.push({
                          id: contact.idHash,
                          isMainIdentity: contact.idHash === someone.idHash
                        });
                      }
                    } catch (e) {
                      // Ignore errors in identity lookup
                    }
                  }
                  
                  console.log(`    - Found ${matchingSomeones.length} Someone objects with this Person ID`);
                  for (const match of matchingSomeones) {
                    console.log(`      - ${match.id} ${match.isMainIdentity ? '(Primary)' : '(Duplicate)'}`);
                  }
                }
              } catch (e) {
                console.log(`  - Error checking Someone: ${e}`);
              }
            }
          }
          console.log("======= END LLM DIAGNOSTIC LOG =======");
          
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
      models.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      
      // Set models
      console.log(`[AIModelSettings] Setting ${models.length} models in state`);
      setModels(models);
      
      if (models.length === 0 && !hasAttemptedRecoveryRef.current) {
        // If we still don't have models, attempt one more approach - look for models in storage directly
        console.log('[AIModelSettings] No models found, attempting model recovery');
        try {
          if (appModel) {
            const manager = appModel.getModelManager();
            if (manager && typeof manager.recoverModelsFromStorage === 'function') {
              console.log('[AIModelSettings] Calling recoverModelsFromStorage()');
              
              // Mark that we've attempted recovery to avoid duplicate attempts
              hasAttemptedRecoveryRef.current = true;
              
              // recoverModelsFromStorage now returns a boolean indicating if models were found
              const modelsRecovered = await manager.recoverModelsFromStorage();
              
              // Only reload the model list if actual models were recovered
              if (modelsRecovered) {
                console.log('[AIModelSettings] Models were recovered, reloading model list');
                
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
              } else {
                console.log('[AIModelSettings] No models were recovered, not reloading model list');
              }
            }
          }
        } catch (recoveryError) {
          console.error('[AIModelSettings] Model recovery attempt failed:', recoveryError);
        }
      }
      
      // Clear error
      setError(undefined);
      
      // Record last load time
      loadingStateRef.current.lastLoadTime = Date.now();
      
      // Return models
      return models;
    } catch (err) {
      console.error('[AIModelSettings] Error loading models:', err);
      setError(getErrorMessage(err));
      
      return [];
    } finally {
      // Always clear loading state
      console.log('[AIModelSettings] Finished loading models, clearing loading state');
      setLoading(false);
      loadingStateRef.current.isLoading = false;
    }
  }, [appModel]);

  // Add automatic timeout for spinner to prevent UI getting stuck
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    
    // If importing is active, set a timeout to detect stuck imports
    if (importing.active) {
      console.log('[AIModelSettings] Setting 30 second timeout for import spinner');
      timeoutId = setTimeout(async () => {
        console.log('[AIModelSettings] Import spinner timeout reached');
        // Check if spinner is still showing after 30 seconds
        if (importing.active) {
          console.error('[AIModelSettings] IMPORT TIMEOUT ERROR: Import spinner stuck for 30 seconds');
          
          // Get current imported model name for diagnostic purposes
          const modelBeingImported = importedModelRef.current;
          console.error(`[AIModelSettings] Model being imported: ${modelBeingImported || 'unknown'}`);
          
          // Immediately hide the spinner to unblock the UI
          setImporting(current => ({
            ...current,
            active: false,
            file: null,
            progress: 0,
            status: null
          }));
          
          // Reset the pending flag
          setPendingImportCompletion(false);
          
          // THROW AN ERROR instead of silently handling it
          const errorMessage = `Import process stuck for model: ${modelBeingImported || 'unknown'}. The import might be completed in the background, but the UI feedback mechanism failed.`;
          
          // Show error dialog with diagnostic info
          Alert.alert(
            t('ai.importError', { defaultValue: 'Import Process Error' }),
            errorMessage
          );
          
          // Throw the actual error - this will appear in logs/crash reports
          throw new Error(errorMessage);
        }
      }, 30000); // 30 seconds timeout
    }
    
    return () => {
      // Clean up timeout if component unmounts or importing state changes
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [importing.active, t]);
  
  // Modify the useEffect for loading models to be more explicit about loading states
  useEffect(() => {
    if (appModel) {
      console.log('[AIModelSettings] Effect triggered, loading models');
      // Set loading to true only when actively loading
      setLoading(true);
      loadingStateRef.current.isLoading = true;
      
      // Execute loadModels and handle its completion
      loadModels().finally(() => {
        // Always ensure loading is set to false when done
        setLoading(false);
        loadingStateRef.current.isLoading = false;
        // Set the last load time to prevent immediate reloading
        loadingStateRef.current.lastLoadTime = Date.now();
      });
    }
  }, [isInitializing, appModel, loadModels]);

  // Set up a listener for model updates
  useEffect(() => {
    if (!appModel) return;
    
    try {
      const manager = appModel.getModelManager();
      if (!manager) {
        console.warn('[AIModelSettings] Cannot set up model update listener: manager not available');
        return;
      }
      
      console.log('[AIModelSettings] Setting up model update listeners');
      
      // Listen for model updates - use listen() method instead of subscribe()
      const unsubscribeModelsUpdated = manager.onModelsUpdated.listen(() => {
        console.log('[AIModelSettings] Received model update event, reloading models');
        // Update loading state ref consistently
        loadingStateRef.current.isLoading = true;
        loadModels().finally(() => {
          loadingStateRef.current.isLoading = false;
        });
      });
      
      // Also listen for model imports - use listen() method instead of subscribe()
      const unsubscribeModelImported = manager.onModelImported.listen((metadata: LLM) => {
        console.log('[AIModelSettings] Received model import event for model:', metadata.name);
        
        // If we have an active import and the imported model matches what we're waiting for,
        // directly clear the importing state rather than relying on the models list update
        if (importing.active && importedModelRef.current === metadata.name) {
          console.log('[AIModelSettings] Imported model matches pending import, clearing importing state');
          setPendingImportCompletion(false);
          importedModelRef.current = null;
          
          // Clear the importing state directly
          setImporting(current => ({
            ...current,
            active: false,
            file: null,
            progress: 0,
            status: null
          }));
          
          console.log('[AIModelSettings] Import spinner cleared based on direct model import notification');
        }
        
        // Still reload the models list to keep it up to date
        loadingStateRef.current.isLoading = true;
        loadModels().finally(() => {
          loadingStateRef.current.isLoading = false;
        });
      });
      
      // Clean up listeners on unmount
      return () => {
        unsubscribeModelsUpdated();
        unsubscribeModelImported();
        console.log('[AIModelSettings] Cleaned up model update listeners');
      };
    } catch (err) {
      console.error('[AIModelSettings] Error setting up model update listeners:', err);
      return () => {}; // Return empty cleanup function
    }
  }, [appModel, loadModels]);
  
  // Add an effect to reload models when the component becomes visible
  // but do it with debouncing to avoid continuous reloading
  useEffect(() => {
    const handleFocus = () => {
      const now = Date.now();
      const timeSinceLastLoad = now - loadingStateRef.current.lastLoadTime;
      
      // Only reload if we haven't loaded in the last 5 seconds and not currently loading
      if (timeSinceLastLoad > 5000 && !loadingStateRef.current.isLoading && !loading) {
        console.log('[AIModelSettings] App came to foreground, reloading models');
        
        // Update the loading state ref
        loadingStateRef.current.isLoading = true;
        loadingStateRef.current.lastLoadTime = now;
        
        // Load models and update the loading state when done
        loadModels().finally(() => {
          loadingStateRef.current.isLoading = false;
        });
      } else {
        console.log('[AIModelSettings] Skipping model reload - too soon or already loading');
      }
    };
    
    // Use subscription approach for app state changes
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        handleFocus();
      }
    });
    
    return () => {
      // Remove subscription on unmount
      subscription.remove();
    };
  }, [loadModels, loading]);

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
    let importTimeout: ReturnType<typeof setTimeout> | null = null;
    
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
      
      // Check if the file URI contains a UUID pattern (common with DocumentPicker)
      const uriParts = file.uri.split('/');
      const uriFilename = uriParts[uriParts.length - 1];
      const isUUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\.\w+$/i.test(uriFilename);
      
      if (isUUID && (!originalFilename || originalFilename === uriFilename)) {
        console.error('[AIModelSettings] Cannot import with UUID filename, no original filename available');
        setImporting(current => ({
          ...current,
          active: false,
          error: 'Could not determine original filename. Please try again or rename the file.'
        }));
        return;
      }
      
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
        uri: file.uri,  // Pass the uri explicitly
        name: originalFilename.replace(/\.(bin|gguf)$/, ''),
        filename: originalFilename, // This is critical - pass the original filename
        active: false,
        deleted: false,
        creator: 'user'
      };
      console.log('[AIModelSettings] Import options:', importOptions);
      
      // Set a timeout to detect if the importFromFile call hangs
      importTimeout = setTimeout(() => {
        console.error('[AIModelSettings] CRITICAL: importFromFile call has been running for over 60 seconds');
        throw new Error('importFromFile operation timed out after 60 seconds');
      }, 60000);
      
      console.log('[AIModelSettings] Calling manager.importFromFile...');
      const importedModel = await manager.importFromFile(importOptions);
      
      // Clear the timeout since import completed
      if (importTimeout) {
        clearTimeout(importTimeout);
        importTimeout = null;
      }
      
      console.log('[AIModelSettings] Model imported successfully:', {
        name: importedModel.name,
        active: importedModel.active,
        $type$: importedModel.$type$,
        filename: importedModel.filename
      });
      
      // Store the imported model name right after successful import
      importedModelRef.current = importedModel.name;
      console.log(`[AIModelSettings] Set importedModelRef.current to: ${importedModel.name}`);
      
      setImporting(current => ({
        ...current,
        status: 'Setting up AI assistant...',
        progress: 0.7
      }));
      console.log('[AIModelSettings] Updated importing state: Setting up AI assistant... (0.7)');
      
      try {
        // Get the AI assistant model from the app model
        const aiAssistantModel = appModel.aiAssistantModel;
        console.log('[AIModelSettings] Got AI assistant model');
        
        // Log the imported model details
        console.log(`[AIModelSettings] Imported model details:`, {
          name: importedModel.name,
          filename: importedModel.filename,
          provider: importedModel.provider || 'lama',
          modelType: importedModel.modelType || 'local'
        });
        
        // Ensure aiAssistantModel exists before using it
        if (!aiAssistantModel) {
          throw new Error('AIAssistantModel not available');
        }
        
        // Contact creation is now handled automatically by AIAssistantModel's event listener
        // No need to manually create the contact here
        console.log(`[AIModelSettings] Contact will be created automatically via AIAssistantModel event listener`);
        const aiSetupStart = Date.now();
        
        // Let's wait a moment to ensure the event has been processed
        await new Promise(resolve => setTimeout(resolve, 500));
        
        console.log(`[AIModelSettings] AI setup completed in ${Date.now() - aiSetupStart}ms`);

        // Run deduplication to clean up any duplicates that might have been created
        try {
          console.log('[AIModelSettings] Running contact duplication check');
          // Set fixDuplicates to false to make it throw an error when duplicates are found
          // This helps us identify the source of duplicate contacts
          const duplicatesFound = await aiAssistantModel.deduplicateContacts({
            logResults: true,
            fixDuplicates: false
          });
          console.log(`[AIModelSettings] Duplicate check completed`);
        } catch (dedupError) {
          console.error('[AIModelSettings] CRITICAL: Duplicate contacts detected after import:', dedupError);
          // Continue despite duplication error, but make it visible in logs for debugging
          
          // Show an alert about the duplicate contacts
          Alert.alert(
            'Duplicate Contacts Detected',
            'Duplicate contacts were found after importing the model. This indicates an issue with the contact creation process. Please check the logs for details.',
            [{ text: 'OK' }]
          );
        }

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
        const loadStart = Date.now();
        
        try {
          await loadModels();
          const loadTime = Date.now() - loadStart;
          console.log(`[AIModelSettings] loadModels() completed in ${loadTime}ms, waiting for UI update`);
          
          // If loading takes too long, log a warning as it might indicate a problem
          if (loadTime > 5000) {
            console.warn(`[AIModelSettings] WARNING: loadModels() took ${loadTime}ms, which is unusually long`);
          }
          
        } catch (loadError) {
          console.error(`[AIModelSettings] loadModels() failed after ${Date.now() - loadStart}ms with error:`, loadError);
          throw loadError; // Re-throw to be caught by outer catch block
        }

        // The spinner will be hidden by the useEffect when models are loaded
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show specific error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            getErrorMessage(aiError)
        );
        
        // Reset pending state
        setPendingImportCompletion(false);
        
        // Don't clear importedModelRef since model was successfully imported
        // This allows the onModelImported listener to still clear the spinner if triggered
        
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
        try {
          await loadModels();
          console.log('[AIModelSettings] Models loaded after AI setup error');
        } catch (loadError) {
          console.error('[AIModelSettings] Failed to load models after AI setup error:', loadError);
        }
      }
    } catch (err) {
      // Clear the import timeout if it exists
      if (importTimeout) {
        clearTimeout(importTimeout);
      }
      
      console.error('[AIModelSettings] Import failed:', err);
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      
      // Reset error and importing state
      setError(getErrorMessage(err));
      setPendingImportCompletion(false);
      
      // Always ensure the spinner is cleared
      console.log('[AIModelSettings] Hiding spinner due to import error');
      setImporting(current => ({
        ...current,
        active: false,
        file: null,
        progress: 0,
        status: null
      }));
      
      // Keep error popup for error conditions
      Alert.alert(
        t('ai.importError', { defaultValue: 'Import Error' }),
        t('ai.importErrorMessage', { defaultValue: 'Failed to import model: ' }) + 
          getErrorMessage(err)
      );
    } finally {
      // Double-check that spinner is hidden in all cases
      setTimeout(() => {
        if (importing.active) {
          console.error('[AIModelSettings] CRITICAL: URL import spinner still active in finally block, this indicates a deeper issue');
          console.log('[AIModelSettings] URL import: Forcing spinner hide');
          setImporting(current => ({
            ...current,
            active: false,
            file: null,
            progress: 0,
            status: null
          }));
          
          // Throw error for stuck spinner in development, log in production
          if (__DEV__) {
            throw new Error('Import spinner did not clear properly after URL import');
          }
        }
      }, 100);
    }
  };

  const handleUrlImport = async (url: string) => {
    let importTimeout: ReturnType<typeof setTimeout> | null = null;
    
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
      
      // Set a timeout to detect if the importFromUrl call hangs
      importTimeout = setTimeout(() => {
        console.error('[AIModelSettings] CRITICAL: importFromUrl call has been running for over 60 seconds');
        throw new Error(`importFromUrl operation timed out after 60 seconds for URL: ${url}`);
      }, 60000);
      
      console.log('[AIModelSettings] Calling manager.importFromUrl...');
      const importedModelDef = await manager.importFromUrl(url);
      
      // Clear the timeout since import completed
      if (importTimeout) {
        clearTimeout(importTimeout);
        importTimeout = null;
      }
      
      console.log('[AIModelSettings] Model definition imported:', importedModelDef);
      
      // Store the imported model name right after successful import
      importedModelRef.current = importedModelDef.name;
      console.log(`[AIModelSettings] Set importedModelRef.current to: ${importedModelDef.name}`);
      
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
        console.log('[AIModelSettings] Got AI assistant model');
        
        // Log the imported model details
        console.log(`[AIModelSettings] Imported model details:`, {
          name: importedModel.name,
          filename: importedModel.filename,
          provider: importedModel.provider || 'lama',
          modelType: importedModel.modelType || 'local'
        });
        
        // Ensure aiAssistantModel exists before using it
        if (!aiAssistantModel) {
          throw new Error('AIAssistantModel not available');
        }
        
        // Contact creation is now handled automatically by AIAssistantModel's event listener
        // No need to manually create the contact here
        console.log(`[AIModelSettings] Contact will be created automatically via AIAssistantModel event listener`);
        const aiSetupStart = Date.now();
        
        // Let's wait a moment to ensure the event has been processed
        await new Promise(resolve => setTimeout(resolve, 500));
        
        console.log(`[AIModelSettings] AI setup completed in ${Date.now() - aiSetupStart}ms`);

        // Run deduplication to clean up any duplicates that might have been created
        try {
          console.log('[AIModelSettings] Running contact duplication check');
          // Set fixDuplicates to false to make it throw an error when duplicates are found
          // This helps us identify the source of duplicate contacts
          const duplicatesFound = await aiAssistantModel.deduplicateContacts({
            logResults: true,
            fixDuplicates: false
          });
          console.log(`[AIModelSettings] Duplicate check completed`);
        } catch (dedupError) {
          console.error('[AIModelSettings] CRITICAL: Duplicate contacts detected after import:', dedupError);
          // Continue despite duplication error, but make it visible in logs for debugging
          
          // Show an alert about the duplicate contacts
          Alert.alert(
            'Duplicate Contacts Detected',
            'Duplicate contacts were found after importing the model. This indicates an issue with the contact creation process. Please check the logs for details.',
            [{ text: 'OK' }]
          );
        }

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
        const loadStart = Date.now();
        
        try {
          await loadModels();
          const loadTime = Date.now() - loadStart;
          console.log(`[AIModelSettings] loadModels() completed in ${loadTime}ms, waiting for UI update`);
          
          // If loading takes too long, log a warning as it might indicate a problem
          if (loadTime > 5000) {
            console.warn(`[AIModelSettings] WARNING: loadModels() took ${loadTime}ms, which is unusually long`);
          }
          
        } catch (loadError) {
          console.error(`[AIModelSettings] loadModels() failed after ${Date.now() - loadStart}ms with error:`, loadError);
          throw loadError; // Re-throw to be caught by outer catch block
        }

        // The spinner will be hidden by the useEffect when models are loaded
      } catch (aiError) {
        console.error('[AIModelSettings] Failed to setup AI assistant:', aiError);
        console.error('[AIModelSettings] Error details:', JSON.stringify(aiError, null, 2));
        
        // Show specific error to user
        Alert.alert(
          t('ai.importError'),
          t('ai.setupError', { defaultValue: 'Model was imported but failed to set up AI assistant: ' }) + 
            getErrorMessage(aiError)
        );
        
        // Reset pending state
        setPendingImportCompletion(false);
        
        // Don't clear importedModelRef since model was successfully imported
        // This allows the onModelImported listener to still clear the spinner if triggered
        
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
        try {
          await loadModels();
          console.log('[AIModelSettings] Models loaded after AI setup error');
        } catch (loadError) {
          console.error('[AIModelSettings] Failed to load models after AI setup error:', loadError);
        }
      }
    } catch (err) {
      // Clear the import timeout if it exists
      if (importTimeout) {
        clearTimeout(importTimeout);
      }
      
      console.error('[AIModelSettings] URL import error:', err);
      console.error('[AIModelSettings] Error details:', JSON.stringify(err, null, 2));
      setError(getErrorMessage(err));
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
          getErrorMessage(err)
      );
    } finally {
      // Double-check that spinner is hidden in all cases
      setTimeout(() => {
        if (importing.active) {
          console.error('[AIModelSettings] CRITICAL: URL import spinner still active in finally block, this indicates a deeper issue');
          console.log('[AIModelSettings] URL import: Forcing spinner hide');
          setImporting(current => ({
            ...current,
            active: false,
            file: null,
            progress: 0,
            status: null
          }));
          
          // Throw error for stuck spinner in development, log in production
          if (__DEV__) {
            throw new Error('Import spinner did not clear properly after URL import');
          }
        }
      }, 100);
    }
  };

  // Add state to track which models are expanded
  const [expandedModels, setExpandedModels] = useState<Record<string, boolean>>({});
  
  // Function to render a model item
  const renderModelItem = useCallback(({ item }: { item: LLM & { contactId?: string; hasContact?: boolean } }) => {
    console.log(`[AIModelSettings] Rendering model item:`, {
      name: item.name,
      size: item.size,
      formattedSize: formatSize(item.size || 0),
      modelType: item.modelType
    });
    
    const isExpanded = expandedModels[item.name] || false;
    
    // Function to toggle expanded state of this model
    const toggleExpanded = () => {
      setExpandedModels(current => ({
        ...current,
        [item.name]: !current[item.name]
      }));
    };
    
    return (
      <View style={{ marginBottom: 8 }}>
        <List.Item
          title={item.name}
          description={`${item.modelType || 'unknown'} - ${formatSize(item.size || 0)}`}
          left={props => <List.Icon {...props} icon="brain" />}
          right={props => (
            <IconButton
              {...props}
              icon={isExpanded ? 'chevron-up' : 'chevron-down'}
              onPress={toggleExpanded}
            />
          )}
          onPress={toggleExpanded}
          style={{ paddingVertical: 8 }}
        />
        
        {isExpanded && (
          <Surface style={{ padding: 16, marginTop: -8, borderTopWidth: 0 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontWeight: 'bold' }}>{t('settings.ai.models.size', { defaultValue: 'Size' })}</Text>
              <Text>{formatSize(item.size || 0)}</Text>
            </View>
            
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontWeight: 'bold' }}>{t('settings.ai.models.type', { defaultValue: 'Type' })}</Text>
              <Text>{item.modelType || 'unknown'}</Text>
            </View>
            
            {item.architecture && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ fontWeight: 'bold' }}>{t('settings.ai.models.architecture', { defaultValue: 'Architecture' })}</Text>
                <Text>{item.architecture}</Text>
              </View>
            )}
            
            {item.contextLength && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ fontWeight: 'bold' }}>{t('settings.ai.models.contextLength', { defaultValue: 'Context Length' })}</Text>
                <Text>{item.contextLength}</Text>
              </View>
            )}
            
            {item.quantization && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ fontWeight: 'bold' }}>{t('settings.ai.models.quantization', { defaultValue: 'Quantization' })}</Text>
                <Text>{item.quantization}</Text>
              </View>
            )}
            
            <Divider style={{ marginVertical: 8 }} />
            
            <Button
              mode="contained"
              color={paperTheme.colors.error}
              onPress={() => handleDelete(item.name)}
              style={{ marginTop: 8 }}
            >
              {t('buttons.delete', { defaultValue: 'Delete' })}
            </Button>
          </Surface>
        )}
      </View>
    );
  }, [expandedModels, handleDelete, t, paperTheme.colors.error]);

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
