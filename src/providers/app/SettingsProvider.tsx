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
  LLMCapability,
  OpenAIProviderConfig
} from '@src/recipes/llm-types';
import { useInstance } from './useInstance';
import i18nInstance from '@src/i18n/config';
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
import type { Settings } from '@src/settings/types';
import { SettingsManager } from '../../settings/SettingsManager';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE, defaultProviderConfigs, defaultSummaryConfig } from '@src/settings/constants';
import { SecureSettingsType, PropertyTreeSettingsType, DEFAULT_SETTINGS } from '@src/settings/types';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';

type Model = AppModel;

interface SettingsContextValue {
  // General settings
  language: string;
  setLanguage: (lang: string) => Promise<void>;
  darkMode: boolean;
  setDarkMode: (enabled: boolean) => Promise<void>;
  
  // LLM settings
  providerConfigs: Settings['ai']['providers'];
  summaryConfig: Settings['ai']['summaryConfig'];
  updateProvider: {
    enable: (providerId: LLMProviderConfig['type'], update: EnableProviderUpdate) => Promise<void>;
    updateSettings: <T extends LLMProviderConfig['type']>(providerId: T, update: UpdateProviderSettingsCommand<T>) => Promise<void>;
  };
  updateSummary: (config: Settings['ai']['summaryConfig']) => Promise<void>;
  
  // Loading states
  isLoading: boolean;
  initializingProviders: Set<LLMProviderConfig['type']>;
  error?: string;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}

interface SettingsProviderProps {
  children: React.ReactNode;
}

// Create a merged update type that includes both enable and settings
type ProviderUpdate = EnableProviderUpdate & Partial<UpdateProviderSettingsCommand<LLMProviderConfig['type']>>;

interface SettingsProviderState {
  isLoading: boolean;
  providerConfigs: Settings['ai']['providers'];
  initializingProviders: Set<LLMProviderConfig['type']>;
  error?: string;
}

export function SettingsProvider({ children }: SettingsProviderProps) {
  const { instance } = useInstance();
  const [state, setState] = useState<SettingsProviderState>({
    isLoading: true,
    providerConfigs: defaultProviderConfigs,
    initializingProviders: new Set(),
  });
  const [llmManager, setLLMManager] = useState<LLMManager | null>(null);
  const [language, setLanguageState] = useState<string>(DEFAULT_SETTINGS.system.language);
  const [darkMode, setDarkModeState] = useState<boolean>(DEFAULT_SETTINGS.system.darkMode);
  const [summaryConfig, setSummaryConfig] = useState<Settings['ai']['summaryConfig']>(defaultSummaryConfig);

  // Load settings from SecureStore at startup
  useEffect(() => {
    async function loadSecureSettings() {
      try {
        console.log('[Settings] Loading secure settings...');
        const [storedLanguage, storedDarkMode, storedApiKeys] = await Promise.all([
          SecureStore.getItemAsync(SECURE_STORE.KEYS.LANGUAGE),
          SecureStore.getItemAsync(SECURE_STORE.KEYS.DARK_MODE),
          SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS)
        ]);

        if (storedLanguage) {
          setLanguageState(storedLanguage);
          await i18nInstance.changeLanguage(storedLanguage);
        }
        if (storedDarkMode !== null) {
          setDarkModeState(storedDarkMode === 'true');
        }
        
        // Load API keys into provider configs
        if (storedApiKeys) {
          console.log('[Settings] Found stored API keys');
          const apiKeys = JSON.parse(storedApiKeys) as Record<string, string>;
          setState(prev => {
            const currentConfigs = prev.providerConfigs;
            return {
              ...prev,
              providerConfigs: {
                ...currentConfigs,
                anthropic: currentConfigs.anthropic ? {
                  ...currentConfigs.anthropic,
                  settings: {
                    ...currentConfigs.anthropic.settings,
                    apiKey: apiKeys.anthropic || ''
                  }
                } : undefined,
                // ... other providers
              }
            };
          });
        }
      } catch (error) {
        console.error('[Settings] Failed to load secure settings:', error);
      }
    }

    loadSecureSettings();
  }, []); // Remove state.providerConfigs dependency

  // Sync settings with PropertyTree when available
  useEffect(() => {
    const settingsManager = instance?.settingsManager;
    if (!settingsManager) return;

    async function syncSettings() {
      try {
        // Load system settings
        const system = await settingsManager!.getValue('system');
        if (!system) {
          // Initialize with current values
          await settingsManager!.setValue('system', {
            language,
            darkMode,
            version: 1
          });
        } else {
          // Update state with PropertyTree values
          setLanguageState(system.language);
          setDarkModeState(system.darkMode);
          await i18nInstance.changeLanguage(system.language);
        }

        // Load stored API keys
        const storedApiKeys = await SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS);
        const apiKeys = storedApiKeys ? JSON.parse(storedApiKeys) : {};

        // Load AI settings
        const ai = await settingsManager!.getValue('ai');
        if (!ai) {
          // Initialize with defaults
          const defaultAi: Settings['ai'] = {
            providers: defaultProviderConfigs,
            summaryConfig: defaultSummaryConfig,
            version: 1
          };
          await settingsManager!.setValue('ai', defaultAi);
          setState(prev => ({
            ...prev,
            providerConfigs: defaultProviderConfigs,
            isLoading: false
          }));
          setSummaryConfig(defaultSummaryConfig);
        } else {
          // Merge stored API keys with provider configs
          const mergedProviders = { ...ai.providers };
          for (const [providerId, apiKey] of Object.entries(apiKeys)) {
            const providerKey = providerId as keyof typeof mergedProviders;
            if (providerKey in mergedProviders && mergedProviders[providerKey]) {
              const config = mergedProviders[providerKey]!;
              mergedProviders[providerKey] = {
                ...config,
                settings: {
                  ...config.settings,
                  apiKey: apiKey as string
                }
              };
            }
          }

          setState(prev => ({
            ...prev,
            providerConfigs: mergedProviders,
            isLoading: false
          }));
          setSummaryConfig(ai.summaryConfig);
        }
      } catch (error) {
        console.error('[Settings] Failed to sync settings:', error);
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to sync settings',
          isLoading: false
        }));
      }
    }

    syncSettings();

    // Subscribe to settings updates
    const unsubscribe = settingsManager!.onSettingsUpdated.listen(async (key) => {
      if (key === 'system') {
        const system = await settingsManager!.getValue('system');
        if (system) {
          setLanguageState(system.language);
          setDarkModeState(system.darkMode);
          await i18nInstance.changeLanguage(system.language);
        }
      } else if (key === 'ai') {
        const ai = await settingsManager!.getValue('ai');
        if (ai) {
          // Load stored API keys
          const storedApiKeys = await SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS);
          const apiKeys = storedApiKeys ? JSON.parse(storedApiKeys) : {};

          // Merge stored API keys with provider configs
          const mergedProviders = { ...ai.providers };
          for (const [providerId, apiKey] of Object.entries(apiKeys)) {
            const providerKey = providerId as keyof typeof mergedProviders;
            if (providerKey in mergedProviders && mergedProviders[providerKey]) {
              const config = mergedProviders[providerKey]!;
              mergedProviders[providerKey] = {
                ...config,
                settings: {
                  ...config.settings,
                  apiKey: apiKey as string
                }
              };
            }
          }

          setState(prev => ({
            ...prev,
            providerConfigs: mergedProviders
          }));
          setSummaryConfig(ai.summaryConfig);
        }
      }
    });

    return () => unsubscribe();
  }, [instance?.settingsManager]);

  // Initialize LLM manager
  useEffect(() => {
    const { settingsManager, channelManager, leuteModel, topicModel } = instance || {};
    if (!settingsManager || !channelManager || !leuteModel || !topicModel) {
      return;
    }

    async function initLLM() {
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        
        const me = await leuteModel!.me();
        const profile = await me.mainProfile();
        
        if (!profile?.personId) {
          throw new Error('Could not get owner profile');
        }

        // Type assertions since we've checked all dependencies above
        const manager = await LLMManager.getInstance(
          profile.personId,
          channelManager as ChannelManager,
          leuteModel as LeuteModel,
          topicModel as TopicModel,
          settingsManager as SettingsManager
        );

        setLLMManager(manager);
        setState(prev => ({ ...prev, isLoading: false }));
      } catch (error) {
        console.error('[Settings] Failed to initialize LLM:', error);
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to initialize LLM',
          isLoading: false
        }));
      }
    }

    initLLM();
  }, [instance?.settingsManager, instance?.channelManager, instance?.leuteModel, instance?.topicModel]);

  // Handle language change
  const setLanguage = useCallback(async (lang: string) => {
    try {
      setState(prev => ({ ...prev, isLoading: true }));

      // Update SecureStore
      await SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, lang);
      
      // Update state
      setLanguageState(lang);
      
      // Update i18n
      await i18nInstance.changeLanguage(lang);

      // Sync with PropertyTree if available
      if (instance?.settingsManager) {
        const system = await instance.settingsManager.getValue('system') || {
          darkMode,
          version: 1
        };
        await instance.settingsManager.setValue('system', {
          ...system,
          language: lang
        });
      }
    } catch (error) {
      setState(prev => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Failed to update language'
      }));
    } finally {
      setState(prev => ({ ...prev, isLoading: false }));
    }
  }, [instance?.settingsManager, darkMode]);

  // Handle dark mode change
  const setDarkMode = useCallback(async (enabled: boolean) => {
    try {
      setState(prev => ({ ...prev, isLoading: true }));

      // Update SecureStore
      await SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(enabled));
      
      // Update state
      setDarkModeState(enabled);

      // Sync with PropertyTree if available
      if (instance?.settingsManager) {
        const system = await instance.settingsManager.getValue('system') || {
          language,
          version: 1
        };
        await instance.settingsManager.setValue('system', {
          ...system,
          darkMode: enabled
        });
      }
    } catch (error) {
      setState(prev => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Failed to update dark mode'
      }));
    } finally {
      setState(prev => ({ ...prev, isLoading: false }));
    }
  }, [instance?.settingsManager, language]);

  // Handle provider enable/disable
  const handleProviderEnable = useCallback(async (
    providerId: LLMProviderConfig['type'],
    update: EnableProviderUpdate
  ) => {
    if (!instance?.settingsManager) return;

    try {
      setState(prev => ({
        ...prev,
        initializingProviders: new Set([...prev.initializingProviders, providerId])
      }));

      const ai = await instance.settingsManager.getValue('ai');
      const currentConfig = ai?.providers[providerId] || defaultProviderConfigs[providerId];
      
      const updatedConfig = {
        ...currentConfig,
        enabled: update.enabled,
        lastUpdated: Date.now()
      };

      const updatedAi: Settings['ai'] = {
        providers: {
          ...(ai?.providers || {}),
          [providerId]: updatedConfig
        },
        summaryConfig: ai?.summaryConfig || defaultSummaryConfig,
        version: 1
      };

      await instance.settingsManager.setValue('ai', updatedAi);

      setState(prev => ({
        ...prev,
        providerConfigs: updatedAi.providers
      }));

      if (update.enabled && llmManager) {
        await llmManager.initializeStoredProviders();
      }
    } catch (error) {
      setState(prev => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Failed to update provider'
      }));
    } finally {
      setState(prev => ({
        ...prev,
        initializingProviders: new Set(
          [...state.initializingProviders].filter(id => id !== providerId)
        )
      }));
    }
  }, [instance?.settingsManager, llmManager]);

  // Handle provider settings update
  const handleProviderSettingsUpdate = useCallback(async <T extends LLMProviderConfig['type']>(
    providerId: T,
    update: UpdateProviderSettingsCommand<T>
  ) => {
    if (!instance?.settingsManager) return;

    try {
      console.log(`[Settings] Updating provider ${providerId} settings:`, update.settings);
      
      setState(prev => ({
        ...prev,
        initializingProviders: new Set([...prev.initializingProviders, providerId])
      }));

      const ai = await instance.settingsManager.getValue('ai');
      const defaultConfig = defaultProviderConfigs[providerId];
      const currentConfig = ai?.providers[providerId] || defaultConfig;
      
      if (!currentConfig) {
        throw new Error(`No configuration found for provider ${providerId}`);
      }

      // Store API key in SecureStore if present
      if ('apiKey' in update.settings) {
        const storedApiKeys = await SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS);
        const apiKeys = storedApiKeys ? JSON.parse(storedApiKeys) : {};
        
        // Only update if the API key has changed
        if (update.settings.apiKey !== apiKeys[providerId]) {
          await SecureStore.setItemAsync(SECURE_STORE.KEYS.API_KEYS, JSON.stringify({
            ...apiKeys,
            [providerId]: update.settings.apiKey
          }));
        }
      }
      
      // Get the latest API key from SecureStore
      const storedApiKeys = await SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS);
      const apiKeys = storedApiKeys ? JSON.parse(storedApiKeys) : {};
      
      // Preserve existing settings while applying updates
      const updatedConfig = {
        ...currentConfig,
        settings: {
          ...currentConfig.settings,
          ...update.settings,
          // Ensure API key from SecureStore takes precedence
          ...(apiKeys[providerId] ? { apiKey: apiKeys[providerId] } : {})
        },
        lastUpdated: Date.now()
      };

      console.log(`[Settings] Updated config for ${providerId}:`, updatedConfig);

      const updatedAi: Settings['ai'] = {
        providers: {
          ...(ai?.providers || {}),
          [providerId]: updatedConfig
        },
        summaryConfig: ai?.summaryConfig || defaultSummaryConfig,
        version: 1
      };

      await instance.settingsManager.setValue('ai', updatedAi);

      setState(prev => ({
        ...prev,
        providerConfigs: updatedAi.providers
      }));

      if (llmManager) {
        await llmManager.initializeStoredProviders();
      }
    } catch (error) {
      console.error(`[Settings] Failed to update ${providerId} settings:`, error);
      setState(prev => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Failed to update provider settings'
      }));
    } finally {
      setState(prev => ({
        ...prev,
        initializingProviders: new Set(
          [...prev.initializingProviders].filter(id => id !== providerId)
        )
      }));
    }
  }, [instance?.settingsManager, llmManager]);

  const value = useMemo<SettingsContextValue>(() => ({
    language,
    setLanguage,
    darkMode,
    setDarkMode,
    providerConfigs: state.providerConfigs,
    summaryConfig,
    updateProvider: {
      enable: handleProviderEnable,
      updateSettings: handleProviderSettingsUpdate
    },
    updateSummary: async (config) => {
      if (!instance?.settingsManager) return;
      const ai = await instance.settingsManager.getValue('ai');
      const updatedAi: Settings['ai'] = {
        providers: ai?.providers || defaultProviderConfigs,
        summaryConfig: config,
        version: 1
      };
      await instance.settingsManager.setValue('ai', updatedAi);
      setSummaryConfig(config);
    },
    isLoading: state.isLoading,
    initializingProviders: state.initializingProviders,
    error: state.error
  }), [
    language,
    darkMode,
    state.providerConfigs,
    summaryConfig,
    state.isLoading,
    state.initializingProviders,
    state.error,
    handleProviderEnable,
    handleProviderSettingsUpdate
  ]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
