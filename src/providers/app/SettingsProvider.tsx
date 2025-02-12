import React, { createContext, useContext, useCallback, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model';
import type { LLMSummaryConfig } from '@src/types/llm';
import type { 
  LLMProviderConfig, 
  EnableProviderUpdate,
  UpdateProviderSettingsCommand,
  CloudProviderConfig,
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  LocalProviderConfig,
  AnthropicSettings,
  CloudLLMSettings,
  HuggingFaceSettings,
  LocalLLMSettings,
  LLM,
  LLMCapability
} from '@src/recipes/llm-types';
import { useInstance } from './useInstance';
import i18n from '@src/i18n/config';
import { LLMManager } from '@src/models/ai/LLMManager';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import type { AppModel } from '@src/models/AppModel';
import type QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type { JournalModel } from '@src/models/journal/JournalModel';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';

type Model = AppModel;

interface SettingsContextType {
  // General settings
  language: string;
  setLanguage: (lang: string) => Promise<void>;
  darkMode: boolean;
  setDarkMode: (enabled: boolean) => Promise<void>;
  
  // LLM settings
  providerConfigs: {
    cloud: CloudProviderConfig;
    anthropic: AnthropicProviderConfig;
    huggingface: HuggingFaceProviderConfig;
    local: LocalProviderConfig;
  };
  summaryConfig: LLMSummaryConfig;
  updateProvider: {
    enable: (providerId: string, update: EnableProviderUpdate) => Promise<void>;
    updateSettings: <T extends LLMProviderConfig['type']>(
      providerId: T, 
      update: UpdateProviderSettingsCommand<T>
    ) => Promise<void>;
  };
  updateSummary: (config: LLMSummaryConfig) => Promise<void>;
  
  // Loading states
  isLoading: boolean;
  error: string | null;
  
  // Import/Export
  importSettings: (settings: any) => Promise<void>;
  exportSettings: () => Promise<string>;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};

interface SettingsProviderProps {
  children: React.ReactNode;
}

// Create default provider configs
const emptyProviderConfigs = {
  cloud: {
    $type$: 'LLMProviderConfig',
    $version$: 1,
    name: '',  // Will be set based on endpoint/model
    modelName: 'Cloud AI',  // Display name
    type: 'cloud',
    enabled: false,
    capabilities: ['chat', 'inference', 'tool_calling'] as LLMCapability[],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 2048,
    settings: {
      temperature: 0.7,
      apiKey: '',
      endpoint: '',
      maxTokens: 2048
    }
  } as CloudProviderConfig,
  anthropic: {
    $type$: 'LLMProviderConfig',
    $version$: 1,
    name: 'claude-3-sonnet',  // Set from model name
    modelName: 'Claude',  // Display name
    type: 'anthropic',
    enabled: false,
    capabilities: ['chat', 'inference', 'tool_calling', 'code'] as LLMCapability[],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 4096,
    settings: {
      temperature: 0.7,
      apiKey: '',
      email: '',
      model: 'claude-3-sonnet',
      maxTokens: 4096
    }
  } as AnthropicProviderConfig,
  huggingface: {
    $type$: 'LLMProviderConfig',
    $version$: 1,
    name: '',  // Will be set based on model
    modelName: 'Hugging Face',  // Display name
    type: 'huggingface',
    enabled: false,
    capabilities: ['inference'] as LLMCapability[],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 2048,
    settings: {
      temperature: 0.7,
      apiKey: '',
      endpoint: 'https://api-inference.huggingface.co/models/',
      model: '',
      maxTokens: 2048
    }
  } as HuggingFaceProviderConfig,
  local: {
    $type$: 'LLMProviderConfig',
    $version$: 1,
    name: '',  // Will be set based on model name
    modelName: 'Local AI',  // Display name
    type: 'local',
    enabled: false,
    capabilities: ['chat', 'inference'] as LLMCapability[],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 2048,
    settings: {
      temperature: 0.7,
      modelPath: '',
      modelName: '',
      threads: 4,
      batchSize: 512,
      maxTokens: 2048
    }
  } as LocalProviderConfig
};

const defaultSummaryConfig: LLMSummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0,
};

// Create a merged update type that includes both enable and settings
type ProviderUpdate = EnableProviderUpdate & Partial<UpdateProviderSettingsCommand<LLMProviderConfig['type']>>;

export function SettingsProvider({ children }: SettingsProviderProps) {
  const { instance } = useInstance();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [llmManager, setLLMManager] = useState<LLMManager | null>(null);
  const [providerConfigs, setProviderConfigs] = useState<typeof emptyProviderConfigs>(emptyProviderConfigs);
  
  // Settings state
  const [language, setLanguageState] = useState('en');
  const [darkMode, setDarkModeState] = useState(false);
  const [summaryConfig, setSummaryConfig] = useState<LLMSummaryConfig>(defaultSummaryConfig);

  // Sync with system color scheme
  const colorScheme = useColorScheme();
  
  // Update theme when dark mode changes
  useEffect(() => {
    // Theme changes are now handled by React Native's theme provider
    // No need to manually toggle classes
  }, [darkMode]);

  // Update language when language state changes
  useEffect(() => {
    if (language && i18n) {
      i18n.changeLanguage(language).catch((err: Error) => {
        console.error('[Settings] Failed to update i18n language:', err);
      });
    }
  }, [language]);

  // Load initial settings
  useEffect(() => {
    if (!instance?.propertyTree) return;

    const loadSettings = async () => {
      setIsLoading(true);
      setError(null);
      
      try {
        // Load language
        const savedLanguage = await instance.propertyTree.getValue('language');
        if (savedLanguage) {
          setLanguageState(savedLanguage);
        }
        
        // Load dark mode
        const savedDarkMode = await instance.propertyTree.getValue('darkMode');
        if (savedDarkMode) {
          const isDarkMode = savedDarkMode === 'true';
          setDarkModeState(isDarkMode);
        }
        
        // Load provider configs from storage or use defaults
        const savedProviderConfigs = await instance.propertyTree.getValue('providerConfigs');
        if (savedProviderConfigs) {
          setProviderConfigs(JSON.parse(savedProviderConfigs));
        } else {
          // Initialize with empty configs first
          setProviderConfigs(emptyProviderConfigs);
        }
        
        const savedSummaryConfig = await instance.propertyTree.getValue('aiSummary');
        if (savedSummaryConfig) {
          setSummaryConfig(JSON.parse(savedSummaryConfig));
        }
      } catch (err) {
        console.error('[Settings] Failed to load settings:', err);
        setError(err instanceof Error ? err.message : 'Failed to load settings');
      } finally {
        setIsLoading(false);
      }
    };

    loadSettings();
  }, [instance?.propertyTree]);

  // Initialize LLM manager when instance is ready
  useEffect(() => {
    let mounted = true;

    async function initLLM() {
      console.log('[SettingsProvider] Starting LLM initialization...');
      console.log('[SettingsProvider] Instance state:', instance?.state.currentState);
      console.log('[SettingsProvider] Required services:', {
        topicModel: !!instance?.topicModel,
        leuteModel: !!instance?.leuteModel,
        channelManager: !!instance?.channelManager,
        aiAssistantModel: !!instance?.aiAssistantModel
      });

      // Wait for instance to be fully initialized
      if (!instance || instance.state.currentState !== 'Initialised') {
        console.log('[SettingsProvider] Instance not ready, waiting...');
        return;
      }

      if (!instance.topicModel || !instance.leuteModel || !instance.channelManager || !instance.aiAssistantModel) {
        console.log('[SettingsProvider] Required services not ready:', {
          topicModel: !!instance.topicModel,
          leuteModel: !!instance.leuteModel,
          channelManager: !!instance.channelManager,
          aiAssistantModel: !!instance.aiAssistantModel
        });
        return;
      }

      try {
        setIsLoading(true);
        setError(null);

        // Get owner's main identity
        console.log('[SettingsProvider] Getting owner identity...');
        const me = await instance.leuteModel.me();
        const mainIdentity = await me.mainIdentity();
        const profile = await me.mainProfile();
        console.log('[SettingsProvider] Got owner profile:', {
          personId: profile?.personId,
          hasLoadedVersion: !!profile?.loadedVersion
        });

        if (!profile?.loadedVersion) {
          throw new Error('Could not get owner profile');
        }

        // Initialize LLM manager
        console.log('[SettingsProvider] Initializing LLM manager...');
        const manager = await LLMManager.getInstance(
          profile.personId,
          instance.channelManager,
          instance.leuteModel,
          instance.topicModel,
          instance.propertyTree
        );

        if (mounted) {
          setLLMManager(manager);
          console.log('[SettingsProvider] LLM manager initialized successfully');
        }

      } catch (err) {
        console.error('[SettingsProvider] Failed to initialize LLM:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to initialize LLM');
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    // Set up state change listener
    console.log('[SettingsProvider] Setting up instance state listener...');
    const unsubscribe = instance?.onUpdated.listen(() => {
      console.log('[SettingsProvider] Instance updated, state:', instance.state.currentState);
      if (instance.state.currentState === 'Initialised') {
        initLLM();
      }
    });

    // Initial check
    initLLM();

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [instance]);

  // Handle provider updates
  const handleProviderEnable = async (
    providerId: string,
    update: ProviderUpdate
  ): Promise<void> => {
    console.log('[SettingsProvider] handleProviderEnable called:', { providerId, update });

    if (!instance?.propertyTree) {
      throw new Error('Property tree not available');
    }

    if (!llmManager) {
      throw new Error('LLM manager not initialized');
    }

    const currentState = { ...providerConfigs };
    const currentConfig = currentState[providerId as keyof typeof currentState];
    if (!currentConfig) {
      throw new Error(`Unknown provider: ${providerId}`);
    }

    try {
      setIsLoading(true);
      setError(null);

      // Get owner's identity
      console.log('[SettingsProvider] Getting owner profile...');
      const me = await instance.leuteModel.me();
      const profile = await me.mainProfile();
      if (!profile) {
        throw new Error('Could not get owner profile');
      }
      console.log('[SettingsProvider] Got owner profile:', profile.personId);

      // Validate provider settings
      console.log('[SettingsProvider] Validating provider settings...');
      if (update.enabled && update.settings) {
        if (providerId === 'anthropic') {
          const settings = update.settings as AnthropicSettings;
          if (!settings.apiKey) {
            throw new Error('API key is required for Anthropic provider');
          }
        }
        // Add validation for other providers here
      }

      // Create updated config
      console.log('[SettingsProvider] Creating updated config...');
      const updatedConfig = {
        ...currentConfig,
        enabled: update.enabled,
        lastUpdated: Date.now()
      };

      if (update.settings) {
        updatedConfig.settings = {
          ...currentConfig.settings,
          ...update.settings
        };
      }

      // Store in property tree
      console.log('[SettingsProvider] Storing updated config in property tree...');
      const updatedConfigs = {
        ...currentState,
        [providerId]: updatedConfig
      };
      await instance.propertyTree.setValue('providerConfigs', JSON.stringify(updatedConfigs));

      // Update local state
      console.log('[SettingsProvider] Updating local state...');
      setProviderConfigs(updatedConfigs as typeof providerConfigs);

      if (update.enabled) {
        // Initialize the provider in LLM manager
        console.log('[SettingsProvider] Initializing provider in LLM manager...');
        if (providerId === 'anthropic' && update.settings) {
          const settings = update.settings as AnthropicSettings;
          try {
            // Store settings in property tree for Claude service to pick up
            await instance.propertyTree.setValue('anthropic', JSON.stringify({
              apiKey: settings.apiKey,
              email: settings.email || '',
              model: settings.model || 'claude-3-sonnet',
              maxTokens: settings.maxTokens || 4096,
              temperature: settings.temperature || 0.7
            }));

            // Trigger LLM manager to initialize the service
            await llmManager.initializeStoredProviders();
            console.log('[SettingsProvider] Claude service initialized successfully');
          } catch (err) {
            console.error('[SettingsProvider] Failed to initialize Claude service:', err);
            // Revert the config changes on failure
            const revertedConfigs = {
              ...currentState,
              [providerId]: {
                ...currentConfig,
                enabled: false
              }
            };
            await instance.propertyTree.setValue('providerConfigs', JSON.stringify(revertedConfigs));
            setProviderConfigs(revertedConfigs as typeof providerConfigs);
            throw err;
          }
        }
        // Add initialization for other providers here
      }

      console.log('[SettingsProvider] Provider update completed successfully');
    } catch (err) {
      console.error('[SettingsProvider] Failed to update provider:', err);
      setError(err instanceof Error ? err.message : 'Failed to update provider');
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // Handle provider settings updates
  const handleProviderSettingsUpdate = async <T extends LLMProviderConfig['type']>(
    providerId: T,
    update: UpdateProviderSettingsCommand<T>
  ) => {
    if (!llmManager) {
      console.warn('[SettingsProvider] LLM manager not initialized');
      return;
    }

    if (!instance?.propertyTree) {
      console.warn('[SettingsProvider] Instance not ready');
      return;
    }

    const currentConfig = providerConfigs[providerId];
    if (!currentConfig) {
      console.warn(`[SettingsProvider] No config found for provider ${providerId}`);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      // Create updated config
      const updatedConfig = {
        ...currentConfig,
        settings: {
          ...currentConfig.settings,
          ...update.settings
        }
      };

      // Only validate email format when enabling the provider
      if (providerId === 'anthropic' && 'email' in update.settings) {
        const email = update.settings.email as string;
        // Allow empty email during typing
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setError('Please enter a valid email address');
          // Don't return - allow invalid email during typing
        }
      }

      // Update name based on provider type and settings
      if (providerId === 'cloud' && 'endpoint' in update.settings && update.settings.endpoint) {
        updatedConfig.name = update.settings.endpoint.toLowerCase().replace(/[^a-z0-9]/g, '-');
        updatedConfig.modelName = update.settings.endpoint;
      } else if (providerId === 'local' && 'modelName' in update.settings && update.settings.modelName) {
        updatedConfig.name = update.settings.modelName.toLowerCase().replace(/[^a-z0-9]/g, '-');
        updatedConfig.modelName = update.settings.modelName;
      } else if (providerId === 'huggingface' && 'model' in update.settings && update.settings.model) {
        updatedConfig.name = update.settings.model.toLowerCase().replace(/[^a-z0-9]/g, '-');
        updatedConfig.modelName = update.settings.model;
      } else if (providerId === 'anthropic' && 'model' in update.settings && update.settings.model) {
        updatedConfig.name = update.settings.model.toLowerCase().replace(/[^a-z0-9]/g, '-');
        updatedConfig.modelName = update.settings.model;
      }

      // Store in property tree
      await instance.propertyTree.setValue('providerConfigs', JSON.stringify({
        ...providerConfigs,
        [providerId]: updatedConfig
      }));

      // Update local state after successful storage
      setProviderConfigs(prev => ({
        ...prev,
        [providerId]: updatedConfig
      }));

    } catch (err) {
      console.error(`[SettingsProvider] Failed to update provider ${providerId} settings:`, err);
      setError(err instanceof Error ? err.message : 'Failed to update provider settings');
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // Settings handlers
  const setLanguage = useCallback(async (lang: string) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await instance.propertyTree.setValue('language', lang);
      setLanguageState(lang);
      await i18n.changeLanguage(lang);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update language');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree]);

  const setDarkMode = useCallback(async (enabled: boolean) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await instance.propertyTree.setValue('darkMode', enabled ? 'true' : 'false');
      setDarkModeState(enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update dark mode');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree]);

  // Memoize provider configs to prevent unnecessary re-renders
  const updateProvider = useMemo(() => ({
    enable: handleProviderEnable,
    updateSettings: handleProviderSettingsUpdate
  }), [handleProviderEnable, handleProviderSettingsUpdate]);

  const updateSummary = useCallback(async (config: LLMSummaryConfig) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await instance.propertyTree.setValue('aiSummary', JSON.stringify(config));
      setSummaryConfig(config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update summary config');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree]);

  const importSettings = useCallback(async (settings: any) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      if (settings.language) {
        await instance.propertyTree.setValue('language', settings.language);
        setLanguageState(settings.language);
        await i18n.changeLanguage(settings.language);
      }
      
      if (settings.darkMode !== undefined) {
        await instance.propertyTree.setValue('darkMode', settings.darkMode ? 'true' : 'false');
        setDarkModeState(settings.darkMode);
      }
      
      if (settings.providerConfigs) {
        // Only update in-memory state for provider configs
        // They will be stored as versioned objects when enabled
        setProviderConfigs(settings.providerConfigs);
      }
      
      if (settings.summaryConfig) {
        await instance.propertyTree.setValue('aiSummary', JSON.stringify(settings.summaryConfig));
        setSummaryConfig(settings.summaryConfig);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import settings');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree]);

  const exportSettings = useCallback(async () => {
    return JSON.stringify({
      language,
      darkMode,
      providerConfigs,
      summaryConfig,
    }, null, 2);
  }, [language, darkMode, providerConfigs, summaryConfig]);

  const value = useMemo(() => ({
    language,
    setLanguage,
    darkMode,
    setDarkMode,
    providerConfigs,
    summaryConfig,
    updateProvider,
    updateSummary,
    isLoading,
    error,
    importSettings,
    exportSettings,
  }), [
    language,
    setLanguage,
    darkMode,
    setDarkMode,
    providerConfigs,
    summaryConfig,
    updateProvider,
    updateSummary,
    isLoading,
    error,
    importSettings,
    exportSettings,
  ]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
