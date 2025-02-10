/**
 * LLMModelManager Component
 * 
 * Manages LLM model storage and settings:
 * - Lists installed models
 * - Shows model details (size, parameters, etc)
 * - Allows deleting models
 * - Shows model usage stats
 */

import React, { useState, useCallback, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Alert, ActivityIndicator, Platform } from 'react-native';
import { Text, List, IconButton, useTheme as usePaperTheme, Surface, TextInput, Appbar, HelperText, Switch, Divider, Dialog, Portal } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useOne } from '@/providers/app/OneProvider';
import { PREDEFINED_MODELS } from '../../models/ai/predefinedModels';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import type { AppModel } from '@src/models/AppModel';
import { useTheme } from '@src/providers/app/AppTheme';
import { useRouter } from 'expo-router';
import { Asset } from 'expo-asset';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { LLMManager } from '@src/models/ai/LLMManager';
import type { LLM } from '@src/types/llm';
import type { LLMDefinition } from '@src/types/ai';
import { useInstance } from '@src/providers/app/useInstance';
import type { AIMetadata } from '../../@OneObjectInterfaces';
import { AIAssistantModel } from '@src/models/AIAssistantModel';

// Types
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { ModelLoadingEvent } from '@src/models/ai/LLMManager';

interface LLMModelManagerProps {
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

export function LLMModelManager({ loading: parentLoading = false, error: parentError }: LLMModelManagerProps) {
  const { t } = useTranslation('settings');
  const { theme, isLoading: themeLoading } = useTheme();
  const paperTheme = usePaperTheme();
  const router = useRouter();
  const { model: appModel, isInitializing } = useOne();

  // Type guard for AppModel
  const isAppModel = (model: any): model is AppModel => {
    return model && 
      typeof model.isModelManagerReady === 'function' && 
      typeof model.getModelManager === 'function' &&
      'onModelManagerReady' in model;
  };

  // Ensure we have the correct type
  if (appModel && !isAppModel(appModel)) {
    console.error('Model is not an AppModel instance');
    return null;
  }

  const [isModelManagerReady, setIsModelManagerReady] = useState(false);

  // Simplified state
  const [state, setState] = useState({
    loading: false,
    error: undefined as string | undefined,
    models: [] as LLM[],
    importing: {
      active: false,
      file: null as string | null,
      progress: 0,
      status: null as string | null
    },
    urlDialog: {
      visible: false,
      url: ''
    }
  });

  // Track model manager readiness
  useEffect(() => {
    if (!appModel) return;
    
    // Check if already ready
    if (appModel.isModelManagerReady()) {
      setIsModelManagerReady(true);
      return;
    }

    // Wait for model manager to be ready
    const unsubscribe = appModel.onModelManagerReady.listen(() => {
      setIsModelManagerReady(true);
    });

    return () => unsubscribe();
  }, [appModel]);

  // Load models when ready
  useEffect(() => {
    if (!appModel || isInitializing || !isModelManagerReady) return;
    loadModels();
  }, [appModel, isInitializing, isModelManagerReady]);

  const loadModels = async () => {
    if (!appModel) return;
    
    console.log('[LLMModelManager] Starting to load models');
    setState(s => ({ ...s, loading: true }));
    try {
      const manager = appModel.getModelManager();
      console.log('[LLMModelManager] Got model manager:', {
        manager,
        events: {
          onModelImported: manager.onModelImported,
          onModelsUpdated: manager.onModelsUpdated,
          onModelLoadingStateChanged: manager.onModelLoadingStateChanged
        }
      });
      
      const modelList = await manager.listModels();
      console.log('[LLMModelManager] Retrieved model list:', modelList);
      
      setState(s => ({ ...s, models: modelList, error: undefined, loading: false }));
    } catch (err) {
      console.error('[LLMModelManager] Failed to load models:', err);
      setState(s => ({ 
        ...s, 
        error: t('settings.ai.models.error.loadFailed'),
        loading: false 
      }));
    }
  };

  const handleOperation = async (operation: () => Promise<void>, errorMsg?: string) => {
    try {
      console.log('[LLMModelManager] Starting operation');
      setState(s => ({ ...s, error: undefined }));
      await operation();
      console.log('[LLMModelManager] Operation completed successfully');
      await loadModels();
    } catch (err) {
      console.error('[LLMModelManager] Operation failed:', err);
      setState(s => ({ 
        ...s, 
        error: errorMsg || (err instanceof Error ? err.message : String(err))
      }));
    }
  };

  const handleFileImport = async () => {
    if (!appModel) {
      console.error('[LLMModelManager] No app model available');
      return;
    }
    
    try {
      console.log('[LLMModelManager] Starting file import process');
      
      // 1. Set initial state
      setState(s => ({ 
        ...s, 
        error: undefined,
        importing: { 
          active: true, 
          file: null,
          progress: 0,
          status: 'Selecting file...' 
        } 
      }));

      // 2. Get file from picker
      console.log('[LLMModelManager] Opening document picker');
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/octet-stream',
        copyToCacheDirectory: true
      });

      console.log('[LLMModelManager] Document picker result:', result);

      if (result.canceled || !result.assets || result.assets.length === 0) {
        console.log('[LLMModelManager] File picker cancelled or no file selected');
        setState(s => ({ 
          ...s, 
          importing: { 
            active: false, 
            file: null,
            progress: 0,
            status: null 
          } 
        }));
        return;
      }

      const asset = result.assets[0];
      console.log('[LLMModelManager] Selected file:', {
        name: asset.name,
        size: asset.size,
        uri: asset.uri
      });

      // 3. Get model manager
      const manager = appModel.getModelManager();
      if (!manager) {
        throw new Error('Model manager not found');
      }
      console.log('[LLMModelManager] Got model manager:', {
        manager,
        events: {
          onModelImported: manager.onModelImported,
          onModelsUpdated: manager.onModelsUpdated,
          onModelLoadingStateChanged: manager.onModelLoadingStateChanged
        }
      });

      // 4. Update status
      setState(s => ({ 
        ...s, 
        importing: { 
          ...s.importing,
          file: asset.name,
          status: 'Importing and initializing model...',
          progress: 0.1
        } 
      }));

      // 5. Create metadata with required versioned object fields
      const me = await appModel.leuteModel.me();
      const profile = await me.mainProfile();
      
      const modelId = asset.name.replace(/\.[^/.]+$/, '');
      const metadata: LLM = {
        $type$: 'LLM',
        $version$: 1,
        $id$: modelId,
        name: modelId,
        filename: asset.name,
        modelType: 'local',
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: asset.size || 0,
        personId: profile.personId,
        architecture: 'llama',
        parameters: 1100000000, // Default for TinyLlama
        contextLength: 2048,
        threads: 4,
        quantization: 'Q4_K_M',
        backend: 'mlx',
        localModel: {
          path: asset.uri,
          loaded: false,
          backend: 'mlx'
        }
      };

      // 6. Import model file
      console.log('[LLMModelManager] Starting model import');
      await manager.importFromFile(asset.uri, metadata);
      console.log('[LLMModelManager] Model imported successfully');

      setState(s => ({
        ...s,
        importing: {
          ...s.importing,
          progress: 0.5,
          status: 'Setting up LLM assistant...'
        }
      }));

      // 7. Set up LLM assistant
      await appModel.aiAssistantModel.setupAIAssistant(metadata as LLM);
      console.log('[LLMModelManager] LLM assistant setup complete');

      setState(s => ({
        ...s,
        importing: {
          ...s.importing,
          progress: 0.7,
          status: 'Initializing LLM topics...'
        }
      }));

      // 8. Initialize LLM topics
      await appModel.aiAssistantModel.initializeAITopics();
      console.log('[LLMModelManager] LLM topics initialized');

      setState(s => ({
        ...s,
        importing: {
          ...s.importing,
          progress: 1,
          status: 'Import complete'
        }
      }));

      // Clear import status after delay
      setTimeout(() => {
        setState(s => ({
          ...s,
          importing: {
            active: false,
            file: null,
            progress: 0,
            status: null
          }
        }));
        // Refresh model list
        loadModels();
      }, 3000);

    } catch (error) {
      console.error('[LLMModelManager] Import failed:', error);
      let errorMessage = error instanceof Error ? error.message : String(error);
      
      // Provide a more helpful message if OneLamaMlx is not available
      if (errorMessage.includes('OneLamaMlx module not found') || errorMessage.includes('SVO-SO2')) {
        const isSimulator = Platform.OS === 'ios' && __DEV__;
        errorMessage = isSimulator
          ? 'Local model acceleration is not available in the iOS Simulator. Please use cloud-based AI providers like Anthropic Claude instead. You can configure cloud providers in the AI settings.'
          : 'Local model acceleration is not available. This could be because:\n- You are using an iOS Simulator\n- The app needs to be restarted\n- The device does not support MLX\n\nConsider using cloud-based AI providers like Anthropic Claude instead.';

        // Show alert with more detailed information
        Alert.alert(
          'Local Models Not Supported',
          isSimulator 
            ? 'The iOS Simulator does not support local AI model acceleration. Please use cloud-based AI providers like Anthropic Claude instead.\n\nYou can configure cloud providers in the AI settings.'
            : 'Local model acceleration is not available on this device. Please use cloud-based AI providers like Anthropic Claude instead.\n\nYou can configure cloud providers in the AI settings.',
          [
            { 
              text: 'Configure Cloud AI',
              onPress: () => {
                // Navigate to cloud AI settings using expo-router
                router.push('/settings/ai?section=cloud');
              }
            },
            { text: 'OK', style: 'cancel' }
          ]
        );
      }
      
      setState(s => ({ 
        ...s, 
        error: errorMessage,
        importing: {
          active: false,
          file: null,
          progress: 0,
          status: null
        }
      }));
    }
  };

  const handleImportFromAsset = async (model: LLMDefinition) => {
    if (!appModel || !model.metadata.downloadUrl) return;
    
    setState(s => ({
      ...s,
      importing: {
        active: true,
        file: model.name,
        progress: 0,
        status: 'Downloading model...'
      }
    }));

    await handleOperation(async () => {
      const manager = appModel.getModelManager();
      await manager.importFromUrl(model.metadata.downloadUrl!, model.id);

      setState(s => ({
        ...s,
        importing: {
          ...s.importing,
          progress: 1,
          status: 'Import complete'
        }
      }));

      // Clear import status after delay
      setTimeout(() => {
        setState(s => ({
          ...s,
          importing: {
            active: false,
            file: null,
            progress: 0,
            status: null
          }
        }));
      }, 3000);
    }, t('settings.ai.models.error.importFailed'));
  };

  // Track model loading states
  const [modelLoadingStates, setModelLoadingStates] = useState<Record<string, {
    state: 'loading' | 'ready' | 'error';
    error?: string;
  }>>({});

  // Listen for model loading state changes
  useEffect(() => {
    if (!appModel?.getModelManager()) return;

    const manager = appModel.getModelManager();
    const unsubscribe = manager.onModelLoadingStateChanged.listen((event: ModelLoadingEvent) => {
      setModelLoadingStates(states => ({
        ...states,
        [event.modelId]: {
          state: event.state,
          error: event.error
        }
      }));

      // If error occurred, update global error state
      if (event.state === 'error' && event.error) {
        setState(s => ({ ...s, error: event.error }));
      }
    });

    return () => unsubscribe();
  }, [appModel]);

  // Show loading state if app is initializing or actively loading models
  const isLoading = isInitializing || !isModelManagerReady || state.loading || 
    Object.values(modelLoadingStates).some(s => s.state === 'loading');
  const error = parentError || state.error;

  if (isLoading) {
    return (
      <View style={localStyles.loadingContainer}>
        <ActivityIndicator size="large" color={paperTheme.colors.primary} />
        <Text style={{ marginTop: 10, color: paperTheme.colors.onSurface }}>
          {isInitializing ? t('common.loading') : t('settings.ai.models.loading')}
        </Text>
      </View>
    );
  }

  // Show error state if app model is not available after initialization
  if (!appModel && !isInitializing) {
    return (
      <View style={localStyles.loadingContainer}>
        <Text style={{ color: paperTheme.colors.error }}>
          {t('settings.ai.models.error.noModel')}
        </Text>
      </View>
    );
  }

  // Show empty state if no models and not importing
  if (state.models.length === 0 && !state.importing.active) {
  return (
      <ScrollView style={localStyles.container}>
        <List.Section>
          <Text variant="titleMedium" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurface }]}>
            {t('settings.ai.models.import.title')}
          </Text>

          <List.Item
            title={<Text>{t('settings.ai.models.import.fromFile')}</Text>}
            description={
              <Text>
                {state.importing.status || error || t('settings.ai.models.import.error.noFile')}
              </Text>
            }
            right={props => (
              state.importing.active ? (
                <ActivityIndicator size="small" color={paperTheme.colors.primary} />
              ) : (
                <IconButton
                  icon="file-upload"
                  iconColor={paperTheme.colors.primary}
                  onPress={handleFileImport}
                  disabled={state.importing.active}
                />
              )
            )}
          />

          <List.Item
            title={<Text>{t('settings.ai.models.import.fromUrl')}</Text>}
            description={
              <Text>
                {t('settings.ai.models.import.error.noUrl')}
              </Text>
            }
            right={props => (
              <IconButton
                icon="link"
                iconColor={paperTheme.colors.primary}
                onPress={() => setState(s => ({ ...s, urlDialog: { visible: true, url: '' } }))}
                disabled={state.importing.active}
              />
            )}
          />

          <Portal>
            <Dialog visible={state.urlDialog.visible} onDismiss={() => setState(s => ({ ...s, urlDialog: { visible: false, url: '' } }))} style={localStyles.urlDialog}>
              <Dialog.Title>{t('settings.ai.models.import.url.title')}</Dialog.Title>
              <Dialog.Content>
                <TextInput
                  label={t('settings.ai.models.import.url.label')}
                  value={state.urlDialog.url}
                  onChangeText={url => setState(s => ({ ...s, urlDialog: { ...s.urlDialog, url } }))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                />
              </Dialog.Content>
              <Dialog.Actions>
                <IconButton
                  icon="close"
                  onPress={() => setState(s => ({ ...s, urlDialog: { visible: false, url: '' } }))}
                />
                <IconButton
                  icon="check"
                  onPress={async () => {
                    const url = state.urlDialog.url;
                    if (!url) return;
                    setState(s => ({ 
                      ...s, 
                      urlDialog: { visible: false, url: '' },
                      importing: {
                        active: true,
                        file: url,
                        progress: 0,
                        status: 'Downloading model...'
                      }
                    }));
                    await handleOperation(async () => {
                      const manager = appModel?.getModelManager();
                      if (!manager) return;
                      await manager.importFromUrl(url);
                    });
                  }}
                  disabled={!state.urlDialog.url}
                />
              </Dialog.Actions>
            </Dialog>
          </Portal>

          <Text variant="bodySmall" style={[localStyles.subsectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
            {t('settings.ai.models.recommended')}
          </Text>

          {PREDEFINED_MODELS.map((predefinedModel) => (
            <List.Item
              key={predefinedModel.name}
              title={<Text>{predefinedModel.name}</Text>}
              description={
                <Text>
                  {`${formatSize(predefinedModel.size)} • ${formatNumber(predefinedModel.parameters)} parameters`}
                </Text>
              }
              right={props => (
                state.importing.active ? (
                  <ActivityIndicator size="small" color={paperTheme.colors.primary} />
                ) : (
                  <IconButton
                    icon="package-variant"
                    iconColor={paperTheme.colors.primary}
                    onPress={() => handleImportFromAsset(predefinedModel)}
                    disabled={state.importing.active}
                  />
                )
              )}
            />
          ))}
        </List.Section>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={localStyles.container}>
      <List.Section>
        <Text variant="titleMedium" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurface }]}>
          {t('settings.ai.models.installed')}
        </Text>

        {state.models.map((model) => (
                <List.Item
            key={model.name}
            title={<Text>{model.name}</Text>}
            description={
              <Text>
                {modelLoadingStates[model.name]?.state === 'loading' 
                  ? t('settings.ai.models.loading')
                  : `${formatSize(model.size)} • ${formatNumber(model.parameters || 0)} parameters`
                }
                {modelLoadingStates[model.name]?.error && (
                  <Text style={{ color: paperTheme.colors.error }}>
                    {'\n'}{modelLoadingStates[model.name].error}
                  </Text>
                )}
              </Text>
            }
            right={props => (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {modelLoadingStates[model.name]?.state === 'loading' ? (
                  <ActivityIndicator size="small" color={paperTheme.colors.primary} />
                ) : (
                  <IconButton
                    icon="delete"
                    iconColor={paperTheme.colors.error}
                    onPress={() => handleOperation(async () => {
                      const manager = appModel?.getModelManager();
                      if (!manager) return;
                      await manager.deleteModel(model.name);
                    })}
                  />
                )}
              </View>
            )}
          />
        ))}

        <Text variant="titleMedium" style={[localStyles.sectionTitle, { color: paperTheme.colors.onSurface }]}>
          {t('settings.ai.models.import.title')}
        </Text>

                <List.Item
          title={<Text>{t('settings.ai.models.import.fromFile')}</Text>}
          description={
            <Text>
              {state.importing.status || error || t('settings.ai.models.import.error.noFile')}
            </Text>
          }
          right={props => (
            state.importing.active ? (
              <ActivityIndicator size="small" color={paperTheme.colors.primary} />
            ) : (
              <IconButton
                icon="file-upload"
                iconColor={paperTheme.colors.primary}
                onPress={handleFileImport}
                disabled={state.importing.active}
              />
            )
          )}
        />

        <List.Item
          title={<Text>{t('settings.ai.models.import.fromUrl')}</Text>}
          description={
            <Text>
              {t('settings.ai.models.import.error.noUrl')}
            </Text>
          }
          right={props => (
            <IconButton
              icon="link"
              iconColor={paperTheme.colors.primary}
              onPress={() => setState(s => ({ ...s, urlDialog: { visible: true, url: '' } }))}
              disabled={state.importing.active}
            />
          )}
        />

      <Portal>
          <Dialog visible={state.urlDialog.visible} onDismiss={() => setState(s => ({ ...s, urlDialog: { visible: false, url: '' } }))} style={localStyles.urlDialog}>
            <Dialog.Title>{t('settings.ai.models.import.url.title')}</Dialog.Title>
          <Dialog.Content>
            <TextInput
                label={t('settings.ai.models.import.url.label')}
                value={state.urlDialog.url}
                onChangeText={url => setState(s => ({ ...s, urlDialog: { ...s.urlDialog, url } }))}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
            />
          </Dialog.Content>
          <Dialog.Actions>
            <IconButton
              icon="close"
                onPress={() => setState(s => ({ ...s, urlDialog: { visible: false, url: '' } }))}
            />
            <IconButton
              icon="check"
                onPress={async () => {
                  const url = state.urlDialog.url;
                  if (!url) return;
                  setState(s => ({ 
                    ...s, 
                    urlDialog: { visible: false, url: '' },
                    importing: {
                      active: true,
                      file: url,
                      progress: 0,
                      status: 'Downloading model...'
                    }
                  }));
                  await handleOperation(async () => {
                    const manager = appModel?.getModelManager();
                    if (!manager) return;
                    await manager.importFromUrl(url);
                  });
                }}
                disabled={!state.urlDialog.url}
            />
          </Dialog.Actions>
        </Dialog>
      </Portal>

        <Text variant="bodySmall" style={[localStyles.subsectionTitle, { color: paperTheme.colors.onSurfaceVariant }]}>
          {t('settings.ai.models.recommended')}
        </Text>

        {PREDEFINED_MODELS.map((predefinedModel) => (
          <List.Item
            key={predefinedModel.name}
            title={<Text>{predefinedModel.name}</Text>}
            description={
              <Text>
                {`${formatSize(predefinedModel.size)} • ${formatNumber(predefinedModel.parameters)} parameters`}
              </Text>
            }
            right={props => (
              state.importing.active ? (
                <ActivityIndicator size="small" color={paperTheme.colors.primary} />
              ) : (
                <IconButton
                  icon="package-variant"
                  iconColor={paperTheme.colors.primary}
                  onPress={() => handleImportFromAsset(predefinedModel)}
                  disabled={state.importing.active}
                />
              )
            )}
          />
        ))}
      </List.Section>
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
  urlDialog: {
    margin: 16,
  },
}); 
