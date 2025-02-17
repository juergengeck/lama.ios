import React, { createContext, useContext, useCallback, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model';
import type { LLMSettings } from '@src/types/llm';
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
  
  /** Map of provider IDs to their configurations */
  providerConfigs: Settings['llm']['providers'];
  /** Function to update a provider's configuration */
  updateProvider: (providerId: 'local' | 'cloud' | 'anthropic' | 'huggingface' | 'openai', config: LLMSettings) => Promise<void>;
  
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
  const [providers, setProviders] = useState<Settings['llm']['providers']>({});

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
   */
  useEffect(() => {
    const settingsManager = instance?.settingsManager;
    if (!settingsManager) return;

    async function syncSettings() {
      try {
        // Load system settings
        const system = await settingsManager!.getValue('system');
        if (!system) {
          await settingsManager!.setValue('system', {
            language,
            darkMode,
            version: 1
          });
        } else {
          setLanguageState(system.language);
          setDarkModeState(system.darkMode);
          await i18nInstance.changeLanguage(system.language);
        }

        // Load AI settings
        const ai = await settingsManager!.getValue('llm');
        if (!ai) {
          const defaultAiSettings = {
            providers: {},
            version: 1
          };
          await settingsManager!.setValue('llm', defaultAiSettings);
          setProviders({});
        } else {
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
      } else if (key === 'llm') {
        const ai = await settingsManager!.getValue('llm');
        if (ai) {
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
    providerConfigs: providers,
    /**
     * Updates the configuration for a specific LLM provider
     * Creates a new version of the settings object to maintain versioning integrity
     * 
     * @param providerId - ID of the provider to update
     * @param config - New provider configuration
     * @throws Error if settings manager is not available or update fails
     */
    updateProvider: async (providerId: 'local' | 'cloud' | 'anthropic' | 'huggingface' | 'openai', config: LLMSettings) => {
      if (!instance?.settingsManager) return;
      
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        
        // Get current AI settings
        const ai = await instance.settingsManager.getValue('llm');
        
        // Ensure required fields are present
        const settings: LLMSettings = {
          $type$: 'LLMSettings',
          $version$: 1,
          type: config.type,
          name: config.name,
          llmName: config.llmName,
          enabled: config.enabled,
          temperature: config.temperature,
          maxTokens: config.maxTokens,
          capabilities: config.capabilities || [],
          lastUpdated: Date.now(),
          ...(config.threads && { threads: config.threads }),
          ...(config.batchSize && { batchSize: config.batchSize }),
          ...(config.backend && { backend: config.backend })
        };

        // Update settings
        const currentSettings = ai || {
          providers: {},
          version: 1
        };

        const newSettings = {
          ...currentSettings,
          providers: {
            ...currentSettings.providers,
            [providerId]: settings
          }
        };

        // Store new version of settings
        await instance.settingsManager.setValue('llm', newSettings);
        
        // Update local state with new providers
        setProviders(newSettings.providers);

        // Store provider config separately
        await instance.settingsManager.storeProviderConfig(providerId, settings);

        // Update LLM manager if available
        const llmManager = instance.getModelManager();
        if (llmManager.isInitialized) {
          await llmManager.updateProviderSettings(providerId, settings);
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
  }), [language, darkMode, providers, state.isLoading, state.error]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
