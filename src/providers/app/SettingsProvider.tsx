import React, { createContext, useContext, useCallback, useState, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model';
import type { LLMSettings } from '@src/recipes/llm';
import type { Settings, SystemSettings, LLMSettingsGroup, DeviceSettingsGroup } from '@src/settings/types';
import { useInstance } from './useInstance';
import i18nInstance from '@src/i18n/config';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE } from '@src/settings/constants';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';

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
  updateProvider: (providerId: LLMSettings['type'], config: LLMSettings) => Promise<void>;
  
  /** Whether settings are currently being loaded or updated */
  isLoading: boolean;
  /** Error message if something went wrong */
  error?: string;

  deviceSettings?: DeviceSettingsGroup;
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
  const [deviceSettings, setDeviceSettings] = useState<DeviceSettingsGroup>();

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

        // Only set from SecureStore if PropertyTree isn't available yet
        if (!instance?.settingsManager) {
          if (storedLanguage) {
            setLanguageState(storedLanguage);
            await i18nInstance.changeLanguage(storedLanguage);
          }
          if (storedDarkMode !== null) {
            setDarkModeState(storedDarkMode === 'true');
          }
        }
      } catch (error) {
        console.error('[Settings] Failed to load secure settings:', error);
      }
    }

    loadSecureSettings();
  }, [instance?.settingsManager]);

  /**
   * Sync settings with PropertyTree when available
   */
  useEffect(() => {
    const settingsManager = instance?.settingsManager;
    if (!settingsManager) return;

    async function syncSettings() {
      try {
        console.log('[Settings] Syncing with PropertyTree...');
        // Load system settings
        const system = await settingsManager!.getValue('system');
        if (!system) {
          // Initialize with current state and store in both places
          const initialSettings: SystemSettings = {
            $type$: 'Settings.system' as const,
            language,
            darkMode
          };
          await settingsManager!.setValue('system', initialSettings);
          await SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, language);
          await SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(darkMode));
        } else {
          // PropertyTree takes precedence
          setLanguageState(system.language);
          setDarkModeState(system.darkMode);
          await i18nInstance.changeLanguage(system.language);
          // Update SecureStore to match
          await SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, system.language);
          await SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(system.darkMode));
        }

        // Load AI settings
        const ai = await settingsManager!.getValue('llm');
        if (!ai) {
          const defaultAiSettings: LLMSettingsGroup = {
            $type$: 'Settings.llm',
            providers: {},
            summaryConfig: {
              enabled: false,
              maxLength: 500
            }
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

  useEffect(() => {
    if (!instance) return;

    const loadSettings = async () => {
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        const deviceSettings = await instance.settingsManager.getValue('device');
        setDeviceSettings(deviceSettings);
        setState(prev => ({ ...prev, error: undefined }));
      } catch (err) {
        console.error('[SettingsProvider] Failed to load settings:', err);
        setState(prev => ({ 
          ...prev, 
          error: err instanceof Error ? err.message : 'Failed to load settings' 
        }));
      } finally {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    };

    loadSettings();
  }, [instance]);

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
          const currentSettings = await instance.settingsManager.getValue('system');
          const updatedSettings: SystemSettings = {
            $type$: 'Settings.system' as const,
            language: lang,
            darkMode: currentSettings?.darkMode ?? darkMode
          };
          await instance.settingsManager.setValue('system', updatedSettings);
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
        
        // Update SecureStore first
        await SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(enabled));
        
        // Then update PropertyTree if available
        if (instance?.settingsManager) {
          const system = await instance.settingsManager.getValue('system') || { 
            $type$: 'Settings.system' as const,
            language, 
            darkMode: enabled
          };
          
          await instance.settingsManager.setValue('system', {
            ...system,
            $type$: 'Settings.system' as const,
            darkMode: enabled
          });
        }
        
        // Only update state after successful storage
        setDarkModeState(enabled);
      } catch (error) {
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update dark mode'
        }));
        // Revert state on error
        setDarkModeState(!enabled);
      } finally {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    },
    providerConfigs: providers,
    /**
     * Updates the configuration for a specific LLM provider
     * Only stores full settings when the provider is being enabled
     * When disabling, only updates the enabled state
     * 
     * @param providerId - ID of the provider to update
     * @param config - Complete provider configuration
     * @throws Error if settings manager is not available or update fails
     */
    updateProvider: async (providerId: LLMSettings['type'], config: LLMSettings) => {
      if (!instance?.settingsManager) return;
      
      try {
        setState(prev => ({ ...prev, isLoading: true }));
        
        // Get LLM manager and check initialization
        const llmManager = await instance.getModelManager();
        if (!llmManager) {
          throw new Error('LLM manager not available');
        }
        
        // Update provider settings
        await llmManager.updateProviderSettings(providerId, config);
        
        // Get updated settings to refresh UI
        const ai = await instance.settingsManager.getValue('llm');
        if (ai) {
          setProviders(ai.providers || {});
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
    error: state.error,
    deviceSettings
  }), [language, darkMode, providers, state.isLoading, state.error, deviceSettings]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
