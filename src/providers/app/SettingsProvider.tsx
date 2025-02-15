import React, { createContext, useContext, useCallback, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model';
import type { LLMSummaryConfig } from '@src/types/llm';
import type { LLMSettings } from '@src/recipes/llm-types';
import type { Settings } from '@src/settings/types';
import { useInstance } from './useInstance';
import i18nInstance from '@src/i18n/config';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE } from '@src/settings/constants';

/**
 * Context value type for the settings provider
 * Contains all settings state and update functions
 */
type SettingsContextValue = {
  /** Current language code */
  language: string;
  /** Function to update the language setting */
  setLanguage: (lang: string) => Promise<void>;
  /** Whether dark mode is enabled */
  darkMode: boolean;
  /** Function to update the dark mode setting */
  setDarkMode: (enabled: boolean) => Promise<void>;
  
  /** Configuration for LLM summary generation */
  summaryConfig: Settings['ai']['summaryConfig'];
  /** Function to update the summary configuration */
  updateSummary: (config: Settings['ai']['summaryConfig']) => Promise<void>;
  /** Map of provider IDs to their configurations */
  providerConfigs: Settings['ai']['providers'];
  /** Function to update a provider's configuration */
  updateProvider: (providerId: string, config: LLMSettings) => Promise<void>;
  
  /** Whether settings are currently being loaded or updated */
  isLoading: boolean;
  /** Error message if something went wrong */
  error?: string;
};

/**
 * React context for settings state and management
 * Provides access to application settings throughout the component tree
 */
const SettingsContext = createContext<SettingsContextValue | null>(null);

/**
 * Hook to access settings context
 * Must be used within a SettingsProvider component
 * 
 * @returns Settings context value containing all settings state and update functions
 * @throws Error if used outside of SettingsProvider
 */
export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}

/**
 * Props for the SettingsProvider component
 */
interface SettingsProviderProps {
  /** Child components that will have access to settings context */
  children: React.ReactNode;
}

/**
 * Internal state interface for the SettingsProvider
 */
interface SettingsProviderState {
  /** Whether settings are currently being loaded or updated */
  isLoading: boolean;
  /** Error message if something went wrong */
  error?: string;
}

/**
 * Default configuration for LLM summary generation
 */
const defaultSummaryConfig: Settings['ai']['summaryConfig'] = {
  enabled: false,
  maxTokens: 4096,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
};

/**
 * Provider component for application settings
 * Manages all application settings including:
 * - Language preferences
 * - Theme settings (dark mode)
 * - LLM provider configurations
 * - Summary generation settings
 * 
 * Handles:
 * - Loading settings from secure storage
 * - Syncing with PropertyTree
 * - Updating settings across the app
 * - Error handling and loading states
 * 
 * @param props - Component props
 * @param props.children - Child components that will have access to settings
 */
export function SettingsProvider({ children }: SettingsProviderProps) {
  const { instance } = useInstance();
  const [state, setState] = useState<SettingsProviderState>({
    isLoading: true
  });
  const [language, setLanguageState] = useState<string>('en');
  const [darkMode, setDarkModeState] = useState<boolean>(false);
  const [summaryConfig, setSummaryConfig] = useState<Settings['ai']['summaryConfig']>(defaultSummaryConfig);
  const [providers, setProviders] = useState<Settings['ai']['providers']>({});

  /**
   * Load settings from SecureStore at startup
   * Retrieves language and dark mode preferences from secure storage
   * and updates the application state accordingly
   */
  useEffect(() => {
    async function loadSecureSettings() {
      try {
        console.log('[Settings] Loading secure settings...');
        const [storedLanguage, storedDarkMode] = await Promise.all([
          SecureStore.getItemAsync(SECURE_STORE.KEYS.LANGUAGE),
          SecureStore.getItemAsync(SECURE_STORE.KEYS.DARK_MODE)
        ]);

        if (storedLanguage) {
          setLanguageState(storedLanguage);
          await i18nInstance.changeLanguage(storedLanguage);
        }
        if (storedDarkMode !== null) {
          setDarkModeState(storedDarkMode === 'true');
        }
      } catch (error) {
        console.error('[Settings] Failed to load secure settings:', error);
      }
    }

    loadSecureSettings();
  }, []);

  /**
   * Sync settings with PropertyTree when available
   * Handles:
   * - Loading and initializing system settings (language, dark mode)
   * - Loading and initializing AI settings (summary config, provider configs)
   * - Subscribing to settings updates
   */
  useEffect(() => {
    const settingsManager = instance?.settingsManager;
    if (!settingsManager) return;

    /**
     * Synchronizes settings between PropertyTree and local state
     * Initializes default values if settings don't exist
     */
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

        // Load AI settings
        const ai = await settingsManager!.getValue('ai');
        if (!ai) {
          // Initialize with defaults
          const defaultAiSettings = {
            summaryConfig,
            providers: {},
            version: 1
          };
          await settingsManager!.setValue('ai', defaultAiSettings);
          setProviders({});
        } else {
          setSummaryConfig(ai.summaryConfig);
          setProviders(ai.providers || {});
        }

        setState(prev => ({ ...prev, isLoading: false }));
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
          setSummaryConfig(ai.summaryConfig);
          setProviders(ai.providers || {});
        }
      }
    });

    return () => unsubscribe();
  }, [instance?.settingsManager]);

  /**
   * Memoized context value containing all settings state and update functions
   * Includes:
   * - Language settings and update function
   * - Dark mode settings and update function
   * - Summary configuration and update function
   * - Provider configurations and update function
   * - Loading state and error information
   */
  const value = useMemo<SettingsContextValue>(() => ({
    language,
    setLanguage: async (lang: string) => {
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        await SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, lang);
        setLanguageState(lang);
        await i18nInstance.changeLanguage(lang);
        if (instance?.settingsManager) {
          const system = await instance.settingsManager.getValue('system') || { darkMode, version: 1 };
          await instance.settingsManager.setValue('system', { ...system, language: lang });
        }
      } catch (error) {
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update language'
        }));
      } finally {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    },
    darkMode,
    setDarkMode: async (enabled: boolean) => {
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        await SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(enabled));
        setDarkModeState(enabled);
        if (instance?.settingsManager) {
          const system = await instance.settingsManager.getValue('system') || { language, version: 1 };
          await instance.settingsManager.setValue('system', { ...system, darkMode: enabled });
        }
      } catch (error) {
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update dark mode'
        }));
      } finally {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    },
    summaryConfig,
    updateSummary: async (config) => {
      if (!instance?.settingsManager) return;
      const ai = await instance.settingsManager.getValue('ai');
      if (!ai) return;
      await instance.settingsManager.setValue('ai', {
        ...ai,
        summaryConfig: config
      });
      setSummaryConfig(config);
    },
    providerConfigs: providers,
    /**
     * Updates the configuration for a specific LLM provider
     * Creates a new version of the settings object to maintain versioning integrity
     * 
     * @param providerId - ID of the provider to update
     * @param config - New provider configuration
     * @throws Error if settings manager is not available or update fails
     */
    updateProvider: async (providerId: string, config: LLMSettings) => {
      if (!instance?.settingsManager) return;
      
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        
        // Get current AI settings
        const ai = await instance.settingsManager.getValue('ai');
        
        // Create fresh provider config with only the valid properties
        const providerConfig: LLMSettings = {
          $type$: 'LLMSettings',
          $version$: 1,
          name: config.name,
          type: config.type,
          enabled: config.enabled,
          capabilities: config.capabilities.slice(),
          temperature: config.temperature,
          maxTokens: config.maxTokens,
          model: config.model,
          lastUpdated: Date.now(),
          // Provider-specific fields
          ...(config.type === 'anthropic' && {
            apiKey: config.apiKey,
            email: config.email
          }),
          ...(config.type === 'openai' && {
            apiKey: config.apiKey,
            organization: config.organization
          }),
          ...(config.type === 'huggingface' && {
            apiKey: config.apiKey,
            endpoint: config.endpoint
          }),
          ...(config.type === 'cloud' && {
            apiKey: config.apiKey,
            endpoint: config.endpoint
          }),
          ...(config.type === 'local' && {
            modelPath: config.modelPath,
            modelName: config.modelName,
            threads: config.threads,
            batchSize: config.batchSize
          })
        };
        
        // Update settings
        const currentSettings = ai || {
          summaryConfig: defaultSummaryConfig,
          providers: {},
          version: 1
        };

        const newSettings = {
          ...currentSettings,
          providers: {
            ...currentSettings.providers,
            [providerId]: providerConfig
          }
        };

        // Store new version of settings
        await instance.settingsManager.setValue('ai', newSettings);
        
        // Update local state with new providers
        setProviders(newSettings.providers);

        // Store provider config separately
        await instance.settingsManager.storeProviderConfig(providerId, providerConfig);

        // Update LLM manager if available
        const llmManager = instance.getModelManager();
        if (llmManager.isInitialized()) {
          await llmManager.updateProviderSettings(providerId, providerConfig);
        }
      } catch (error) {
        console.error('[Settings] Failed to update provider:', error);
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update provider settings'
        }));
        throw error;
      } finally {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    },
    isLoading: state.isLoading,
    error: state.error
  }), [
    language,
    darkMode,
    summaryConfig,
    providers,
    state.isLoading,
    state.error,
    instance?.settingsManager
  ]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
