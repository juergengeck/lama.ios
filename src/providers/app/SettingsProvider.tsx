import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { AIProviderConfig, AISummaryConfig, CloudAISettings, LocalAISettings } from '@src/types/ai';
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
  providerConfigs: Record<string, AIProviderConfig>;
  summaryConfig: AISummaryConfig;
  updateProvider: (providerId: string, config: Partial<AIProviderConfig>) => Promise<void>;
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
const defaultProviderConfigs: Record<string, AIProviderConfig> = {
  local: {
    $type$: 'AIProviderConfig',
    id: 'local',
    model: 'llama2',
    capabilities: ['chat', 'completion'],
    enabled: false,
    settings: {
      modelBlobHash: undefined,
      modelName: '',
      architecture: '',
      threads: 4,
      batchSize: 512,
      temperature: 0.7,
      nGpuLayers: 0
    },
    lastUpdated: Date.now()
  },
  cloud: {
    $type$: 'AIProviderConfig',
    id: 'cloud',
    model: 'gpt-4',
    capabilities: ['chat', 'completion'],
    enabled: false,
    settings: {
      endpoint: '',
      apiKey: '',
      maxTokens: 2048,
      temperature: 0.7
    },
    lastUpdated: Date.now()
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
  const { instance } = useInstance() as { instance: Model | undefined };
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Settings state
  const [language, setLanguageState] = useState('en');
  const [darkMode, setDarkModeState] = useState(false);
  const [providerConfigs, setProviderConfigs] = useState<Record<string, AIProviderConfig>>(defaultProviderConfigs);
  const [summaryConfig, setSummaryConfig] = useState<AISummaryConfig>(defaultSummaryConfig);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [deviceSettings, setDeviceSettings] = useState<DeviceSettingsGroup>(defaultDeviceSettingsGroup);

  // Sync with system color scheme
  const colorScheme = useColorScheme();
  
  // Update theme when dark mode changes
  useEffect(() => {
    // Theme changes are now handled by React Native's theme provider
    // No need to manually toggle classes
  }, [darkMode]);

  // Update i18n language when language state changes
  useEffect(() => {
    i18n.changeLanguage(language).catch(err => {
      console.error('[Settings] Failed to update i18n language:', err);
    });
  }, [language]);

  // Load language from direct storage at mount
  useEffect(() => {
    const loadEarlySettings = async () => {
      try {
        // Get language from direct storage
        const storedLanguage = await getStoredLanguage();
        if (storedLanguage) {
          console.log('[SettingsProvider] Loaded early language setting:', storedLanguage);
          setLanguageState(storedLanguage);
        }
      } catch (err) {
        console.error('[SettingsProvider] Error loading early settings:', err);
      }
    };
    
    // Only load early if propertyTree is not yet available
    if (!instance?.propertyTree) {
      loadEarlySettings();
    }
  }, [instance?.propertyTree]);

  // Define loadSettings function
  const loadSettings = async () => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      // Simply save the current language to propertyTree
      await instance.propertyTree.setValue('language', language);
      console.log(`[SettingsProvider] Saved language to propertyTree: ${language}`);
      
      // Load the rest of settings
      // Load dark mode
      const savedDarkMode = await instance.propertyTree.getValue('darkMode');
      if (savedDarkMode) {
        const isDarkMode = savedDarkMode === 'true';
        setDarkModeState(isDarkMode);
      }
      
      // Load AI settings
      const savedProviderConfigs = await instance.propertyTree.getValue('aiProviders');
      if (savedProviderConfigs) {
        setProviderConfigs(JSON.parse(savedProviderConfigs));
      }
      
      const savedSummaryConfig = await instance.propertyTree.getValue('aiSummary');
      if (savedSummaryConfig) {
        setSummaryConfig(JSON.parse(savedSummaryConfig));
      }
      
      // Load device settings
      const savedDeviceConfig = await instance.propertyTree.getValue('deviceConfig');
      if (savedDeviceConfig) {
        setDeviceConfig(JSON.parse(savedDeviceConfig));
      }
      
      const savedDeviceSettings = await instance.propertyTree.getValue('deviceSettings');
      if (savedDeviceSettings) {
        setDeviceSettings(JSON.parse(savedDeviceSettings));
      } else {
        // Use SettingsManager defaults if no saved settings
        setDeviceSettings(SettingsManager.getDefaultDeviceSettings());
      }
    } catch (err) {
      console.error('[Settings] Failed to load settings:', err);
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setIsLoading(false);
    }
  };

  // Load settings when instance is available
  useEffect(() => {
    if (instance) {
      loadSettings();
    } else {
      // If no instance is available, use default settings
      console.warn('[SettingsProvider] No instance available, using default settings');
      
      // ALWAYS use SettingsManager for device settings defaults
      setDeviceSettings(SettingsManager.getDefaultDeviceSettings());
      setDeviceConfig({
        ...defaultDeviceConfig,
        // Ensure device config matches SettingsManager defaults
        discoveryEnabled: false
      });
      
      // Set default AI settings
      setProviderConfigs(defaultProviderConfigs);
      setSummaryConfig(defaultSummaryConfig);
      
      setIsLoading(false);
    }
  }, [instance]);

  // Settings handlers
  const setLanguage = useCallback(async (lang: string) => {
    setIsLoading(true);
    setError(null);
    
    try {
      // Always update direct storage first
      await setStoredLanguage(lang);
      setLanguageState(lang);
      
      // Then update propertyTree if available
      if (instance?.propertyTree) {
        await instance.propertyTree.setValue('language', lang);
      }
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

  const updateProvider = (providerId: string, updates: Partial<AIProviderConfig>): Promise<void> => {
    console.log(`[SettingsProvider] Updating provider ${providerId} with:`, updates);
    
    return new Promise<void>((resolve, reject) => {
      setProviderConfigs(prevConfigs => {
        try {
          console.log(`[SettingsProvider] Previous provider configs:`, prevConfigs);
          
          // Find the provider to update
          const currentProvider = prevConfigs[providerId];
          if (!currentProvider) {
            console.error(`[SettingsProvider] Provider with ID ${providerId} not found`);
            return prevConfigs;
          }
          
          // Create a deep copy of the current provider configuration to avoid direct mutation
          const updatedProvider = JSON.parse(JSON.stringify(currentProvider));
          
          // Properly merge nested settings
          if (updates.settings) {
            updatedProvider.settings = {
              ...updatedProvider.settings,
              ...updates.settings,
            };
            
            // Ensure the API key and endpoint are properly set if provided for cloud provider
            if (providerId === 'cloud') {
              if ('apiKey' in updates.settings) {
                console.log(`[SettingsProvider] Setting API key for provider ${providerId}`);
                (updatedProvider.settings as CloudAISettings).apiKey = updates.settings.apiKey as string;
              }
              
              if ('endpoint' in updates.settings) {
                console.log(`[SettingsProvider] Setting endpoint for provider ${providerId}`);
                (updatedProvider.settings as CloudAISettings).endpoint = updates.settings.endpoint as string;
              }
            }
          }
          
          // Apply other updates
          const newProvider = {
            ...updatedProvider,
            ...updates,
            settings: updatedProvider.settings, // Keep our updated settings
            lastUpdate: Date.now(),
          };
          
          console.log(`[SettingsProvider] New provider config:`, newProvider);
          
          // Save to propertyTree for persistence - using setValue instead of setProperty
          if (instance && instance.propertyTree) {
            const path = `settings.ai.providers.${providerId}`;
            console.log(`[SettingsProvider] Saving provider config to ${path}`);
            
            // Use setValue with JSON.stringify instead of setProperty
            instance.propertyTree.setValue(path, JSON.stringify(newProvider)).catch((error: Error) => {
              console.error(`[SettingsProvider] Error saving provider config:`, error);
            });
            
            // Also update the aiProviders master record
            const newConfigs = {
              ...prevConfigs,
              [providerId]: newProvider
            };
            
            // Save all providers in one entry
            instance.propertyTree.setValue('aiProviders', JSON.stringify(newConfigs)).catch((error: Error) => {
              console.error(`[SettingsProvider] Error saving all providers:`, error);
            });
          } else {
            console.warn('[SettingsProvider] No propertyTree available, provider config not saved');
          }
          
          // Check if enabling a provider
          if (updates.enabled === true && !currentProvider.enabled) {
            console.log(`[SettingsProvider] Provider ${providerId} has been enabled`);
            
            // Check if we should create topics
            const shouldCreateTopics = 
              (providerId === 'cloud' && (newProvider.settings as CloudAISettings)?.apiKey) ||
              (providerId === 'local' && (newProvider.settings as LocalAISettings)?.modelPath);
            
            if (shouldCreateTopics) {
              console.log(`[SettingsProvider] Provider ${providerId} has required settings, initializing AI topics`);
              
              // Get the aiAssistantModel from instance safely
              const appInstance = instance as any;
              
              // Initialize AI topics if the AIAssistantModel is available
              if (appInstance.aiAssistantModel) {
                console.log('[SettingsProvider] AIAssistantModel found, initializing AI topics');
                appInstance.aiAssistantModel.initializeAITopics().catch((error: Error) => {
                  console.error('[SettingsProvider] Error initializing AI topics:', error);
                  // Don't throw, just log the error to avoid failing the settings update
                });
              } else {
                console.warn('[SettingsProvider] AIAssistantModel not available, cannot initialize AI topics');
              }
            }
          }
          
          // Create new configs object with updated provider
          const newConfigs = {
            ...prevConfigs,
            [providerId]: newProvider
          };
          
          resolve();
          return newConfigs;
        } catch (error) {
          console.error('[SettingsProvider] Error updating provider config:', error);
          reject(error);
          return prevConfigs;
        }
      });
    });
  };

  const updateSummary = useCallback(async (config: Partial<AISummaryConfig>) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const newConfig = {
        ...summaryConfig,
        ...config,
      };
      
      await instance.propertyTree.setValue('aiSummary', JSON.stringify(newConfig));
      setSummaryConfig(newConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update summary config');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, summaryConfig]);
  
  // Device settings handlers
  const updateDeviceConfig = useCallback(async (config: Partial<DeviceConfig>) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const newConfig = {
        ...deviceConfig,
        ...config,
        lastUpdated: Date.now()
      };
      
      await instance.propertyTree.setValue('deviceConfig', JSON.stringify(newConfig));
      setDeviceConfig(newConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update device config');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, deviceConfig]);
  
  const updateDeviceSettings = useCallback(async (settings: Partial<DeviceSettingsGroup>) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const newSettings = {
        ...deviceSettings,
        ...settings
      };
      
      await instance.propertyTree.setValue('deviceSettings', JSON.stringify(newSettings));
      setDeviceSettings(newSettings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update device settings');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, deviceSettings]);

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
        await instance.propertyTree.setValue('aiProviders', JSON.stringify(settings.providerConfigs));
        setProviderConfigs(settings.providerConfigs);
      }
      
      if (settings.summaryConfig) {
        await instance.propertyTree.setValue('aiSummary', JSON.stringify(settings.summaryConfig));
        setSummaryConfig(settings.summaryConfig);
      }
      
      if (settings.deviceConfig) {
        await instance.propertyTree.setValue('deviceConfig', JSON.stringify(settings.deviceConfig));
        setDeviceConfig(settings.deviceConfig);
      }
      
      if (settings.deviceSettings) {
        await instance.propertyTree.setValue('deviceSettings', JSON.stringify(settings.deviceSettings));
        setDeviceSettings(settings.deviceSettings);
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
      deviceConfig,
      deviceSettings,
    }, null, 2);
  }, [language, darkMode, providerConfigs, summaryConfig, deviceConfig, deviceSettings]);

  const value = {
    language,
    setLanguage,
    darkMode,
    setDarkMode,
    providerConfigs,
    summaryConfig,
    updateProvider,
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
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
