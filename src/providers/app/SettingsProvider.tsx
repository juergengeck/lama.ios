import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMSummaryConfig } from '@src/types/llm';
import type { 
  LLMProviderConfig, 
  EnableProviderUpdate,
  UpdateProviderSettingsCommand,
  CloudProviderConfig,
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  LocalProviderConfig
} from '@src/recipes/LLMRecipes';
import { useInstance } from './useInstance';
import i18n from '@src/i18n';
import { LLMManager } from '@src/services/LLMManager';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

interface Model extends BaseModel {
  propertyTree: {
    getValue: (key: string) => Promise<string | null>;
    setValue: (key: string, value: string) => Promise<void>;
  };
  leuteModel: LeuteModel;
  channelManager: ChannelManager;
  topicModel: TopicModel;
}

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

// Default configurations
const defaultProviderConfigs: Record<string, LLMProviderConfig> = {
  cloud: {
    $type$: 'LLMProviderConfig' as const,
    $version$: 1,
    $id$: 'cloud',
    name: 'cloud',
    modelName: 'gpt-4',
    type: 'cloud',
    enabled: false,
    capabilities: ['chat', 'inference'],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 2048,
    settings: {
      temperature: 0.7,
      endpoint: '',
      maxTokens: 2048,
      apiKey: ''
    }
  },
  anthropic: {
    $type$: 'LLMProviderConfig' as const,
    $version$: 1,
    $id$: 'anthropic',
    name: 'anthropic',
    modelName: 'claude-3',
    type: 'anthropic',
    enabled: false,
    capabilities: ['chat', 'inference'],
    lastUpdated: Date.now(),
    temperature: 0.7,
    maxTokens: 4096,
    settings: {
      temperature: 0.7,
      maxTokens: 4096,
      apiKey: '',
      model: 'claude3'
    }
  },
  huggingface: {
    $type$: 'LLMProviderConfig' as const,
    $version$: 1,
    $id$: 'huggingface',
    name: 'huggingface',
    modelName: 'mistral-7b',
    type: 'huggingface',
    enabled: false,
    capabilities: ['chat', 'inference'],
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
  const [providerConfigs, setProviderConfigs] = useState<SettingsContextType['providerConfigs']>({
    cloud: {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      $id$: 'cloud',
      name: 'cloud',
      modelName: 'gpt-4',
      type: 'cloud',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      settings: {
        temperature: 0.7,
        endpoint: '',
        maxTokens: 2048,
        apiKey: ''
      }
    },
    anthropic: {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      $id$: 'anthropic',
      name: 'anthropic',
      modelName: 'claude-3',
      type: 'anthropic',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 4096,
      settings: {
        temperature: 0.7,
        maxTokens: 4096,
        apiKey: '',
        model: 'claude3'
      }
    },
    huggingface: {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      $id$: 'huggingface',
      name: 'huggingface',
      modelName: 'mistral-7b',
      type: 'huggingface',
      enabled: false,
      capabilities: ['chat', 'inference'],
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
    },
    local: {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      $id$: 'local',
      name: 'local',
      modelName: 'llama-2-7b',
      type: 'local',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      settings: {
        temperature: 0.7,
        modelPath: '',
        modelName: '',
        threads: 4,
        batchSize: 512
      }
    }
  });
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
    i18n.changeLanguage(language).catch((err: Error) => {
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
          // Merge saved configs with defaults to ensure all required fields exist
          const parsedConfigs = JSON.parse(savedProviderConfigs);
          const mergedConfigs = {
            cloud: { ...defaultProviderConfigs.cloud, ...parsedConfigs.cloud } as CloudProviderConfig,
            anthropic: { ...defaultProviderConfigs.anthropic, ...parsedConfigs.anthropic } as AnthropicProviderConfig,
            huggingface: { ...defaultProviderConfigs.huggingface, ...parsedConfigs.huggingface } as HuggingFaceProviderConfig,
            local: { ...defaultProviderConfigs.local, ...parsedConfigs.local } as LocalProviderConfig
          };
          setProviderConfigs(mergedConfigs);
        } else {
          // If no saved configs exist, use defaults
          setProviderConfigs({
            cloud: defaultProviderConfigs.cloud as CloudProviderConfig,
            anthropic: defaultProviderConfigs.anthropic as AnthropicProviderConfig,
            huggingface: defaultProviderConfigs.huggingface as HuggingFaceProviderConfig,
            local: defaultProviderConfigs.local as LocalProviderConfig
          });
          
          // Save default configs
          await instance.propertyTree.setValue(
            'aiProviders',
            JSON.stringify(defaultProviderConfigs)
          );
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

  // Update provider settings
  const updateProvider = {
    enable: async (providerId: string, update: EnableProviderUpdate) => {
      setIsLoading(true);
      setError(null);

      if (!instance) {
        throw new Error('Model instance not available');
      }

      try {
        // Type guard to ensure providerId is a valid key
        if (!['cloud', 'anthropic', 'huggingface', 'local'].includes(providerId)) {
          throw new Error(`Invalid provider: ${providerId}`);
        }

        // Get current config from state with proper typing
        const config = providerConfigs[providerId as keyof typeof providerConfigs];
        if (!config) {
          throw new Error(`Provider not configured: ${providerId}`);
        }

        const updatedConfig = {
          ...config,
          enabled: update.enabled,
          lastUpdated: Date.now()
        };

        // If enabling the provider, ensure profile and topic exist
        if (update.enabled) {
          // Get LLM manager instance
          const me = await instance.leuteModel.me();
          const profile = await me.mainProfile();
          if (!profile) {
            throw new Error('Profile not available');
          }

          const llmManager = await LLMManager.getInstance(
            profile.personId,
            instance.channelManager,
            instance.leuteModel,
            instance.topicModel
          );

          // Create or find identity for the provider
          const displayName = providerId === 'anthropic' ? 'Claude' :
                            providerId === 'cloud' ? 'GPT-4' :
                            providerId === 'huggingface' ? 'HuggingFace' :
                            'Local AI';

          const personId = await llmManager.createLLMIdentity(displayName);
          updatedConfig.personId = personId;

          // Create topic for the provider
          await llmManager.createModelTopic({
            ...updatedConfig,
            personId
          });
        }

        // Save to storage - store the entire providers object
        const updatedProviders = {
          ...providerConfigs,
          [providerId]: updatedConfig
        };

        await instance.propertyTree.setValue(
          'llm.providers',
          JSON.stringify(updatedProviders)
        );

        // Update state
        setProviderConfigs(updatedProviders);
      } catch (err) {
        console.error('[Settings] Failed to update provider:', err);
        setError(err instanceof Error ? err.message : 'Failed to update provider');
        throw err;
      } finally {
        setIsLoading(false);
      }
    },

    updateSettings: async <T extends LLMProviderConfig['type']>(
      providerId: T,
      update: UpdateProviderSettingsCommand<T>
    ) => {
      setIsLoading(true);
      setError(null);

      if (!instance) {
        throw new Error('Model instance not available');
      }

      try {
        // Type guard to ensure providerId is a valid key
        if (!['cloud', 'anthropic', 'huggingface', 'local'].includes(providerId)) {
          throw new Error(`Invalid provider: ${providerId}`);
        }

        // Get current config from state with proper typing
        const config = providerConfigs[providerId as keyof typeof providerConfigs];
        if (!config) {
          throw new Error(`Provider not configured: ${providerId}`);
        }

        const updatedConfig = {
          ...config,
          ...update,
          lastUpdated: Date.now()
        };

        // Save to storage - store the entire providers object
        const updatedProviders = {
          ...providerConfigs,
          [providerId]: updatedConfig
        };

        await instance.propertyTree.setValue(
          'llm.providers',
          JSON.stringify(updatedProviders)
        );

        // Update state
        setProviderConfigs(updatedProviders);
      } catch (err) {
        console.error('[Settings] Failed to update provider settings:', err);
        setError(err instanceof Error ? err.message : 'Failed to update provider settings');
        throw err;
      } finally {
        setIsLoading(false);
      }
    }
  };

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
