import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMSummaryConfig } from '@src/types/llm';
import type { LLMProviderConfig } from '@src/recipes/LLMRecipes';
import { useInstance } from './useInstance';
import i18n from '@src/i18n/config';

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
  
  // LLM settings
  providerConfigs: Record<string, LLMProviderConfig>;
  summaryConfig: LLMSummaryConfig;
  updateProvider: (providerId: string, config: Partial<LLMProviderConfig>) => Promise<void>;
  updateSummary: (config: Partial<LLMSummaryConfig>) => Promise<void>;
  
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
const defaultProviderConfigs = {
  local: {
    $type$: 'LLMProviderConfig' as const,
    $version$: 1,
    $id$: 'local',
    modelName: 'llama2',
    capabilities: ['chat', 'code', 'summarize'],
    enabled: false,
    settings: {
      modelPath: '',
      modelName: '',
      threads: 4,
      batchSize: 512,
      temperature: 0.7
    },
    lastUpdated: Date.now()
  },
  cloud: {
    $type$: 'LLMProviderConfig' as const,
    $version$: 1,
    $id$: 'cloud',
    modelName: 'gpt-4',
    capabilities: ['chat', 'code', 'summarize'],
    enabled: false,
    settings: {
      endpoint: '',
      maxTokens: 2048,
      apiKey: '',
      temperature: 0.7
    },
    lastUpdated: Date.now()
  }
};

const defaultSummaryConfig: LLMSummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0,
};

export function SettingsProvider({ children }: SettingsProviderProps) {
  const { instance } = useInstance() as { instance: Model | undefined };
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Settings state
  const [language, setLanguageState] = useState('en');
  const [darkMode, setDarkModeState] = useState(false);
  const [providerConfigs, setProviderConfigs] = useState<Record<string, LLMProviderConfig>>(defaultProviderConfigs);
  const [summaryConfig, setSummaryConfig] = useState<LLMSummaryConfig>(defaultSummaryConfig);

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
        
        // Load AI settings
        const savedProviderConfigs = await instance.propertyTree.getValue('aiProviders');
        if (savedProviderConfigs) {
          setProviderConfigs(JSON.parse(savedProviderConfigs));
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

  const updateProvider = useCallback(async (
    providerId: string, 
    config: Partial<LLMProviderConfig>
  ) => {
    if (!instance?.propertyTree) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const newConfigs = {
        ...providerConfigs,
        [providerId]: {
          ...providerConfigs[providerId],
          ...config,
        },
      };
      
      await instance.propertyTree.setValue('aiProviders', JSON.stringify(newConfigs));
      setProviderConfigs(newConfigs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update provider');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, providerConfigs]);

  const updateSummary = useCallback(async (config: Partial<LLMSummaryConfig>) => {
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

  const value = {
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
  };

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
} 
