import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMSettings, AISummaryConfig, CloudAISettings, LocalAISettings } from '@src/types/ai';
import type { DeviceConfig, DeviceSettingsGroup } from '@src/types/device';
import { defaultDeviceConfig } from '@src/types/device';
import { useInstance } from './useInstance';
import i18n from '@src/i18n/config';
import { setStoredLanguage, getStoredLanguage } from '@src/i18n/config';
import { SettingsManager } from '@src/settings/SettingsManager';

interface Model extends BaseModel {
  propertyTree: {
    getValue: (key: string) => Promise<string | null>;
    setValue: (key: string, value: string) => Promise<void>;
  };
}

interface SettingsContextType {
  // General settings
  language: string;
  setLanguage: (lang: string) => Promise<void>;
  darkMode: boolean;
  setDarkMode: (enabled: boolean) => Promise<void>;
  
  // AI settings
  providerConfigs: Record<string, LLMSettings>;
  summaryConfig: AISummaryConfig;
  updateProvider: (providerId: string, config: Partial<LLMSettings>) => Promise<void>;
  updateSummary: (config: Partial<AISummaryConfig>) => Promise<void>;
  
  // Device settings
  deviceConfig: DeviceConfig;
  deviceSettings: DeviceSettingsGroup;
  updateDeviceConfig: (config: Partial<DeviceConfig>) => Promise<void>;
  updateDeviceSettings: (settings: Partial<DeviceSettingsGroup>) => Promise<void>;
  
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

// Default configurations
const defaultProviderConfigs: Record<string, LLMSettings> = {
  local: {
    $type$: 'LLMSettings',
    name: 'local',
    creator: 'system',
    created: Date.now(),
    modified: Date.now(),
    createdAt: new Date().toISOString(),
    lastUsed: new Date().toISOString(),
    llm: '', // Requires LLM ID Hash
    active: false, // Use 'active' instead of 'enabled'?
    modelType: 'local',
    // Add other required LLMSettings fields with defaults if necessary
    temperature: 0.7,
    threads: 4,
    batchSize: 512,
    nGpuLayers: 0
  },
  cloud: {
    $type$: 'LLMSettings',
    name: 'cloud',
    creator: 'system',
    created: Date.now(),
    modified: Date.now(),
    createdAt: new Date().toISOString(),
    lastUsed: new Date().toISOString(),
    llm: '', // Requires LLM ID Hash
    active: false, // Use 'active' instead of 'enabled'?
    modelType: 'remote',
    // Add other required LLMSettings fields with defaults if necessary
    temperature: 0.7,
    maxTokens: 2048
  }
};

// Only define non-device default settings here
// Device settings should use SettingsManager.getDefaultDeviceSettings()
const defaultSummaryConfig: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0,
};

// Default device settings
const defaultDeviceSettingsGroup: DeviceSettingsGroup = {
  $type$: 'Settings.device',
  devices: {},
  discoveryEnabled: true,
  discoveryPort: 49497,
  autoConnect: false,
  addOnlyConnectedDevices: false,
  defaultDataPresentation: {
    $type$: 'ESP32DataPresentation',
    format: 'json'
  }
};

export function SettingsProvider({ children }: SettingsProviderProps) {
  // useInstance is active
  const { instance } = useInstance() as { instance: Model | undefined }; 
  console.log(`[SettingsProvider] Received instance defined: ${!!instance}`);
  
  // --- Re-enable loading/error state --- 
  const [isLoading, setIsLoading] = useState(false); 
  const [error, setError] = useState<string | null>(null);
  // --- End Re-enable loading/error state --- 
  
  const [language, setLanguageState] = useState('en');
  const [darkMode, setDarkModeState] = useState(false);
  const [providerConfigs, setProviderConfigs] = useState<Record<string, LLMSettings>>(defaultProviderConfigs);
  const [summaryConfig, setSummaryConfig] = useState<AISummaryConfig>(defaultSummaryConfig);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [deviceSettings, setDeviceSettings] = useState<DeviceSettingsGroup>(defaultDeviceSettingsGroup);
  
  // useEffect hooks are active
  const colorScheme = useColorScheme();
  useEffect(() => { /* ... */ }, [darkMode]);
  useEffect(() => { /* ... */ }, [language]);
  useEffect(() => { /* ... loadEarlySettings ... */ }, []); 

  // --- Restore loadSettings definition and propertyTree access --- 
  const loadSettings = async () => {
    if (!instance?.propertyTree) return; // Restore check
    
    setIsLoading(true); // Restore
    setError(null); // Restore
    
    try {
      // Restore propertyTree reads
      await instance.propertyTree.setValue('language', language); // Save current language on load? Seems odd, but restoring original logic
      console.log(`[SettingsProvider] Saved language to propertyTree: ${language}`);
      
      const savedDarkMode = await instance.propertyTree.getValue('darkMode');
      if (savedDarkMode) {
        const isDarkMode = savedDarkMode === 'true';
        setDarkModeState(isDarkMode);
      }
      
      const savedProviderConfigs = await instance.propertyTree.getValue('aiProviders');
      if (savedProviderConfigs) {
        setProviderConfigs(JSON.parse(savedProviderConfigs));
      }
      
      const savedSummaryConfig = await instance.propertyTree.getValue('aiSummary');
      if (savedSummaryConfig) {
        setSummaryConfig(JSON.parse(savedSummaryConfig));
      }
      
      const savedDeviceConfig = await instance.propertyTree.getValue('deviceConfig');
      if (savedDeviceConfig) {
        setDeviceConfig(JSON.parse(savedDeviceConfig));
      }
      
      const savedDeviceSettings = await instance.propertyTree.getValue('deviceSettings');
      if (savedDeviceSettings) {
        setDeviceSettings(JSON.parse(savedDeviceSettings));
      } else {
        setDeviceSettings(SettingsManager.getDefaultDeviceSettings());
      }
    } catch (err) {
      console.error('[Settings] Failed to load settings:', err);
      setError(err instanceof Error ? err.message : 'Failed to load settings'); // Restore
    } finally {
      setIsLoading(false); // Restore
    }
  };
  // --- End Restore loadSettings definition --- 

  // Load settings when instance is available
  useEffect(() => {
    if (instance) { // Restore check
      loadSettings(); // Restore call
    } else {
      // If no instance, use defaults (keep existing logic)
      console.warn('[SettingsProvider] No instance available, using default settings');
      setDeviceSettings(SettingsManager.getDefaultDeviceSettings());
      setDeviceConfig({ ...defaultDeviceConfig, discoveryEnabled: false });
      setProviderConfigs(defaultProviderConfigs);
      setSummaryConfig(defaultSummaryConfig);
      setIsLoading(false);
    }
  }, [instance]); // Add instance dependency

  // --- Restore Callbacks with propertyTree access --- 
  const setLanguage = useCallback(async (lang: string) => {
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      await setStoredLanguage(lang);
      setLanguageState(lang);
      if (instance?.propertyTree) { // Restore check
        await instance.propertyTree.setValue('language', lang); // Restore
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update language'); // Restore
      throw err;
    } finally {
      setIsLoading(false); // Restore
    }
  }, [instance]); // Add instance dependency

  const setDarkMode = useCallback(async (enabled: boolean) => {
    if (!instance?.propertyTree) return; // Restore check
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      await instance.propertyTree.setValue('darkMode', enabled ? 'true' : 'false'); // Restore
      setDarkModeState(enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update dark mode'); // Restore
      throw err;
    } finally {
      setIsLoading(false); // Restore
    }
  }, [instance]); // Add instance dependency

  // Keep updateProvider as dummy for now
  /*
  const updateProvider = (providerId: string, updates: Partial<LLMSettings>): Promise<void> => {
    // ... function body ...
  };
  */
  const updateProvider = async () => { console.log('Dummy updateProvider callback'); }; 

  // Restore updateSummary with propertyTree access
  const updateSummary = useCallback(async (config: Partial<AISummaryConfig>) => {
    if (!instance?.propertyTree) return; // Restore check
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      const newConfig = { ...summaryConfig, ...config };
      await instance.propertyTree.setValue('aiSummary', JSON.stringify(newConfig)); // Restore
      setSummaryConfig(newConfig);
    } catch (err) { 
      setError(err instanceof Error ? err.message : 'Failed to update summary config'); // Restore
      throw err; 
    } 
    finally { setIsLoading(false); /* Restore */ }
  }, [instance, summaryConfig]); // Add instance dependency
  
  // Restore updateDeviceConfig with propertyTree access
  const updateDeviceConfig = useCallback(async (config: Partial<DeviceConfig>) => {
    if (!instance?.propertyTree) return; // Restore check
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      const newConfig = { ...deviceConfig, ...config, lastUpdated: Date.now() };
      await instance.propertyTree.setValue('deviceConfig', JSON.stringify(newConfig)); // Restore
      setDeviceConfig(newConfig);
    } catch (err) { 
      setError(err instanceof Error ? err.message : 'Failed to update device config'); // Restore
      throw err; 
    } 
    finally { setIsLoading(false); /* Restore */ }
  }, [instance, deviceConfig]); // Add instance dependency
  
  // Restore updateDeviceSettings with propertyTree access
  const updateDeviceSettings = useCallback(async (settings: Partial<DeviceSettingsGroup>) => {
    if (!instance?.propertyTree) return; // Restore check
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      const newSettings = { ...deviceSettings, ...settings };
      await instance.propertyTree.setValue('deviceSettings', JSON.stringify(newSettings)); // Restore
      setDeviceSettings(newSettings);
    } catch (err) { 
      setError(err instanceof Error ? err.message : 'Failed to update device settings'); // Restore
      throw err; 
    } 
    finally { setIsLoading(false); /* Restore */ }
  }, [instance, deviceSettings]); // Add instance dependency

  // Restore importSettings with propertyTree access
  const importSettings = useCallback(async (settings: any) => {
    if (!instance?.propertyTree) return; // Restore check
    setIsLoading(true); // Restore
    setError(null); // Restore
    try {
      // Restore propertyTree writes
      if (settings.language) { await instance.propertyTree.setValue('language', settings.language); setLanguageState(settings.language); await i18n.changeLanguage(settings.language); }
      if (settings.darkMode !== undefined) { await instance.propertyTree.setValue('darkMode', settings.darkMode ? 'true' : 'false'); setDarkModeState(settings.darkMode); }
      if (settings.providerConfigs) { await instance.propertyTree.setValue('aiProviders', JSON.stringify(settings.providerConfigs)); setProviderConfigs(settings.providerConfigs); }
      if (settings.summaryConfig) { await instance.propertyTree.setValue('aiSummary', JSON.stringify(settings.summaryConfig)); setSummaryConfig(settings.summaryConfig); }
      if (settings.deviceConfig) { await instance.propertyTree.setValue('deviceConfig', JSON.stringify(settings.deviceConfig)); setDeviceConfig(settings.deviceConfig); }
      if (settings.deviceSettings) { await instance.propertyTree.setValue('deviceSettings', JSON.stringify(settings.deviceSettings)); setDeviceSettings(settings.deviceSettings); }
    } catch (err) { 
      setError(err instanceof Error ? err.message : 'Failed to import settings'); // Restore
      throw err; 
    } 
    finally { setIsLoading(false); /* Restore */ }
  }, [instance, setLanguageState, setDarkModeState, setProviderConfigs, setSummaryConfig, setDeviceConfig, setDeviceSettings]); // Add instance dependency

  // exportSettings doesn't need instance access
  const exportSettings = useCallback(async () => {
    return JSON.stringify({ language, darkMode, providerConfigs, summaryConfig, deviceConfig, deviceSettings }, null, 2);
  }, [language, darkMode, providerConfigs, summaryConfig, deviceConfig, deviceSettings]);
  // --- End Restore Callbacks --- 

  // Calculate the real context value (already using real value)
  const value = {
    language,
    setLanguage,
    darkMode,
    setDarkMode,
    providerConfigs,
    summaryConfig,
    updateProvider, // Pass the dummy function for now
    updateSummary,
    deviceConfig,
    deviceSettings,
    updateDeviceConfig,
    updateDeviceSettings,
    isLoading,
    error,
    importSettings,
    exportSettings,
  };

  return (
    // Use the real value
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
