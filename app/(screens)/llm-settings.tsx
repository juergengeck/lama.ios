/**
 * LLM Settings Screen
 * 
 * Provides interface for configuring language model providers and settings.
 * Includes:
 * - AI Provider configuration (Cloud, Anthropic, HuggingFace, OpenAI)
 * - Model management (import, download, delete)
 * - General LLM settings (temperature, tokens, etc)
 */

import React, { useState, useCallback, useEffect } from 'react';
import { ScrollView, View, StyleSheet, Switch, Text, TouchableOpacity, TextInput, useColorScheme } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { useOne } from '@src/providers/app/OneProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, List, useTheme } from 'react-native-paper';
import { LLMManager, LLMManagerState } from '@src/models/ai/LLMManager';
import type { Channel } from '@refinio/one.models/lib/models/ChannelManager.js';

// Types
import type { 
  LLMProviderConfig, 
  OpenAIProviderConfig,
  CloudProviderConfig,
  AnthropicProviderConfig,
  HuggingFaceProviderConfig,
  UpdateProviderSettingsCommand,
  OpenAISettings,
  CloudLLMSettings,
  AnthropicSettings,
  HuggingFaceSettings,
} from '@src/recipes/llm-types';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { SettingsManager } from '@src/settings/SettingsManager';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';

interface ProviderConfigs {
  openai?: OpenAIProviderConfig;
  cloud?: CloudProviderConfig;
  anthropic?: AnthropicProviderConfig;
  huggingface?: HuggingFaceProviderConfig;
}

interface AppModel extends BaseModel {
  owner?: {
    email?: string;
    personId?: SHA256IdHash<Person>;
  };
  settingsManager?: SettingsManager;
  channelManager?: ChannelManager;
  leuteModel?: LeuteModel;
  topicModel?: TopicModel;
}

// Type guards for provider settings
const isOpenAISettings = (settings: any): settings is OpenAISettings => {
  return settings && 'apiKey' in settings && 'model' in settings;
};

const isAnthropicSettings = (settings: any): settings is AnthropicSettings => {
  return settings && 'apiKey' in settings && 'model' in settings && 'email' in settings;
};

const isCloudSettings = (settings: any): settings is CloudLLMSettings => {
  return settings && 'apiKey' in settings && 'endpoint' in settings;
};

const isHuggingFaceSettings = (settings: any): settings is HuggingFaceSettings => {
  return settings && 'apiKey' in settings && 'endpoint' in settings;
};

const defaultModels = {
  openai: [
    { label: 'GPT-4', value: 'gpt-4' },
    { label: 'GPT-4 Turbo', value: 'gpt-4-turbo-preview' },
    { label: 'GPT-3.5 Turbo', value: 'gpt-3.5-turbo' }
  ],
  anthropic: [
    { label: 'Claude 3 Opus', value: 'claude-3-opus' },
    { label: 'Claude 3 Sonnet', value: 'claude-3-sonnet' },
    { label: 'Claude 3 Haiku', value: 'claude-3-haiku' }
  ],
  huggingface: [
    { label: 'Mistral 7B', value: 'mistral-7b' },
    { label: 'Llama 2', value: 'llama-2' },
    { label: 'Mixtral', value: 'mixtral' }
  ]
};

export default function LLMSettingsScreen() {
  const { t } = useTranslation('llm');
  const router = useRouter();
  const { instance } = useOne() as { instance?: AppModel };
  const ownerEmail = instance?.owner?.email;
  const { 
    providerConfigs: rawConfigs, 
    updateProvider, 
    isLoading,
    darkMode,
  } = useSettings();

  const colorScheme = useColorScheme();
  const isDark = darkMode ?? colorScheme === 'dark';

  // Initialize with empty object if rawConfigs is undefined
  const providerConfigs = rawConfigs ?? {};
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [localSettings, setLocalSettings] = useState<ProviderConfigs>({});
  const [togglingProviders, setTogglingProviders] = useState<Set<string>>(new Set());
  const [llmState, setLLMState] = useState<LLMManagerState>('initializing');
  const [error, setError] = useState<string | null>(null);

  // Initialize local settings with defaults when provider configs change
  useEffect(() => {
    if (rawConfigs) {
      const newSettings = { ...rawConfigs };
      
      // Set defaults for OpenAI if not set
      if (newSettings.openai && !newSettings.openai.settings) {
        const settings = newSettings.openai.settings as OpenAISettings;
        if (!settings?.model) {
          newSettings.openai = {
            ...newSettings.openai,
            settings: {
              ...settings,
              model: defaultModels.openai[0].value
            }
          };
        }
      }
      
      // Set defaults for Anthropic if not set
      if (newSettings.anthropic && !newSettings.anthropic.settings) {
        const settings = newSettings.anthropic.settings as AnthropicSettings;
        if (!settings?.model) {
          newSettings.anthropic = {
            ...newSettings.anthropic,
            settings: {
              ...settings,
              model: defaultModels.anthropic[1].value // Default to Sonnet
            }
          };
        }
      }
      
      // Set defaults for HuggingFace if not set
      if (newSettings.huggingface && !newSettings.huggingface.settings) {
        const settings = newSettings.huggingface.settings as HuggingFaceSettings;
        if (!settings?.model) {
          newSettings.huggingface = {
            ...newSettings.huggingface,
            settings: {
              ...settings,
              model: defaultModels.huggingface[0].value,
              endpoint: 'https://api-inference.huggingface.co/models/'
            }
          };
        }
      }
      
      setLocalSettings(newSettings);
    }
  }, [rawConfigs]);

  // Subscribe to LLM manager state changes
  useEffect(() => {
    if (!instance?.settingsManager || !instance.owner?.personId || 
        !instance.channelManager || !instance.leuteModel || !instance.topicModel) {
      return;
    }

    const unsubscribe = LLMManager.getInstance(
      instance.owner.personId,
      instance.channelManager,
      instance.leuteModel,
      instance.topicModel,
      instance.settingsManager
    ).then(manager => {
      if (!manager) return;
      
      // Get initial state
      setLLMState(manager.getModelState());
      
      // Listen for state changes
      return manager.onStateChange.listen(state => {
        setLLMState(state);
        
        // If we hit an error while toggling, clear the toggling state
        if (state === 'error') {
          setTogglingProviders(new Set());
        }
      });
    });

    return () => {
      unsubscribe.then(unsub => unsub?.());
    };
  }, [instance?.settingsManager, instance?.owner?.personId, 
      instance?.channelManager, instance?.leuteModel, instance?.topicModel]);

  const canEnableProvider = useCallback((providerId: keyof ProviderConfigs) => {
    const config = localSettings[providerId];
    if (!config?.settings) return false;

    switch (providerId) {
      case 'openai':
        return isOpenAISettings(config.settings) && !!config.settings.apiKey && !!config.settings.model;
      case 'anthropic':
        return isAnthropicSettings(config.settings) && !!config.settings.apiKey && !!config.settings.model && !!config.settings.email;
      case 'cloud':
        return isCloudSettings(config.settings) && !!config.settings.apiKey && !!config.settings.endpoint;
      case 'huggingface':
        return isHuggingFaceSettings(config.settings) && !!config.settings.apiKey && !!config.settings.endpoint;
      default:
        return false;
    }
  }, [localSettings]);

  const updateLocalSettings = useCallback(async (providerId: keyof ProviderConfigs, settings: Partial<any>) => {
    // Update local state
    setLocalSettings(prev => ({
      ...prev,
      [providerId]: {
        ...prev[providerId],
        settings: {
          ...prev[providerId]?.settings,
          ...settings
        }
      }
    }));

    // Immediately store in settings manager
    try {
      const currentSettings = localSettings[providerId]?.settings || {};
      const updatedSettings = {
        ...currentSettings,
        ...settings
      };
      await updateProvider.settings(providerId, updatedSettings);
    } catch (error) {
      console.error(`[LLMSettings] Failed to store settings for ${providerId}:`, error);
      setError(error instanceof Error ? error.message : 'Failed to store settings');
    }
  }, [updateProvider, localSettings]);

  const handleProviderToggle = useCallback(async (providerId: keyof ProviderConfigs) => {
    const config = providerConfigs[providerId];
    const isEnabled = config?.enabled || false;

    console.log(`[LLMSettings] Starting to ${isEnabled ? 'disable' : 'enable'} ${providerId}`);
    setTogglingProviders(prev => new Set([...prev, providerId]));
    setError(null);
    
    try {
      if (isEnabled) {
        await updateProvider.enable(providerId, { enabled: false });
      } else {
        // First, ensure we have the local settings stored
        const settings = localSettings[providerId]?.settings;
        if (!settings) {
          throw new Error('Provider settings not found');
        }

        // Store the settings first, before attempting to enable
        console.log(`[LLMSettings] Storing settings for ${providerId}:`, settings);
        await updateProvider.settings(providerId, settings);

        if (canEnableProvider(providerId)) {
          // Then enable the provider
          await updateProvider.enable(providerId, { enabled: true });
        } else {
          setExpandedProviders(prev => ({
            ...prev,
            [providerId]: true
          }));
        }
      }
    } catch (error) {
      console.error(`[LLMSettings] Failed to ${isEnabled ? 'disable' : 'enable'} ${providerId}:`, error);
      setError(error instanceof Error ? error.message : 'Failed to toggle provider');
      setExpandedProviders(prev => ({
        ...prev,
        [providerId]: true
      }));
    } finally {
      setTogglingProviders(prev => {
        const next = new Set(prev);
        next.delete(providerId);
        return next;
      });
    }
  }, [providerConfigs, localSettings, canEnableProvider, updateProvider]);

  const toggleProvider = (providerId: string) => {
    setExpandedProviders(prev => ({
      ...prev,
      [providerId]: !prev[providerId]
    }));
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? '#000000' : '#F2F2F7',
    },
    group: {
      marginTop: 16,
      backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
      borderRadius: 10,
      overflow: 'hidden',
      marginHorizontal: 16,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      minHeight: 54,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? '#38383A' : '#C6C6C8',
    },
    rowLast: {
      borderBottomWidth: 0,
    },
    labelContainer: {
      flex: 1,
      marginRight: 16,
      paddingVertical: 10,
    },
    label: {
      fontSize: 17,
      color: isDark ? '#FFFFFF' : '#000000',
      marginBottom: 2,
    },
    description: {
      fontSize: 13,
      color: isDark ? '#98989F' : '#8E8E93',
    },
    header: {
      fontSize: 13,
      color: isDark ? '#98989F' : '#6D6D72',
      marginBottom: 8,
      marginLeft: 16,
      textTransform: 'uppercase',
      marginTop: 35,
    },
    input: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 17,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? '#38383A' : '#C6C6C8',
      color: isDark ? '#FFFFFF' : '#000000',
      backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
    },
    backButton: {
      color: isDark ? '#0A84FF' : '#007AFF',
      marginLeft: 16,
      fontSize: 32,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: 16,
      fontSize: 17,
      color: isDark ? '#FFFFFF' : '#000000',
    },
    listItem: {
      padding: 16,
    },
  });

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <Stack.Screen
        options={{
          title: t('title'),
          headerLeft: () => (
            <TouchableOpacity onPress={() => router.back()}>
              <Text style={styles.backButton}>‹</Text>
            </TouchableOpacity>
          ),
          headerStyle: {
            backgroundColor: isDark ? '#000000' : '#F2F2F7',
          },
          headerTitleStyle: {
            color: isDark ? '#FFFFFF' : '#000000',
          },
        }}
      />
      {isLoading ? (
        <View style={[styles.centerContainer, { backgroundColor: isDark ? '#000000' : '#F2F2F7' }]}>
          <ActivityIndicator size="large" color={isDark ? '#FFFFFF' : '#000000'} />
          <Text style={[styles.loadingText, { color: isDark ? '#FFFFFF' : '#000000' }]}>
            {t('status.loading')}
          </Text>
        </View>
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="automatic">
          <Text style={styles.header}>{t('providers.title')}</Text>
          <View style={styles.group}>
            {/* OpenAI Provider */}
            <TouchableOpacity 
              style={styles.row}
              onPress={() => toggleProvider('openai')}
            >
              <View style={styles.labelContainer}>
                <Text style={styles.label}>{t('providers.openai.title')}</Text>
                <Text style={styles.description}>{t('providers.openai.description')}</Text>
              </View>
              {togglingProviders.has('openai') ? (
                <ActivityIndicator size="small" style={{ marginRight: 8 }} />
              ) : (
                <Switch
                  value={providerConfigs.openai?.enabled || false}
                  onValueChange={() => handleProviderToggle('openai')}
                  disabled={isLoading}
                />
              )}
            </TouchableOpacity>
            {expandedProviders['openai'] && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.openai.apiKey')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.openai?.settings?.apiKey}
                  onChangeText={(value) => updateLocalSettings('openai', { apiKey: value })}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <List.Item
                  title={t('providers.openai.model')}
                  description={defaultModels.openai.find(m => m.value === localSettings.openai?.settings?.model)?.label || t('providers.selectModel')}
                  onPress={() => {
                    const currentModel = localSettings.openai?.settings?.model;
                    const currentIndex = defaultModels.openai.findIndex(m => m.value === currentModel);
                    const nextIndex = (currentIndex + 1) % defaultModels.openai.length;
                    updateLocalSettings('openai', { model: defaultModels.openai[nextIndex].value });
                  }}
                  style={styles.listItem}
                />
              </>
            )}

            {/* Anthropic Provider */}
            <TouchableOpacity 
              style={styles.row}
              onPress={() => toggleProvider('anthropic')}
            >
              <View style={styles.labelContainer}>
                <Text style={styles.label}>{t('providers.anthropic.title')}</Text>
                <Text style={styles.description}>{t('providers.anthropic.description')}</Text>
              </View>
              {togglingProviders.has('anthropic') ? (
                <ActivityIndicator size="small" style={{ marginRight: 8 }} />
              ) : (
                <Switch
                  value={providerConfigs.anthropic?.enabled || false}
                  onValueChange={() => handleProviderToggle('anthropic')}
                  disabled={isLoading}
                />
              )}
            </TouchableOpacity>
            {expandedProviders['anthropic'] && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.anthropic.apiKey')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.anthropic?.settings?.apiKey}
                  onChangeText={(value) => updateLocalSettings('anthropic', { apiKey: value })}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.anthropic.email')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.anthropic?.settings?.email || ownerEmail || ''}
                  onChangeText={(value) => updateLocalSettings('anthropic', { 
                    email: value || ownerEmail || '' 
                  })}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                />
                <List.Item
                  title={t('providers.anthropic.model')}
                  description={defaultModels.anthropic.find(m => m.value === localSettings.anthropic?.settings?.model)?.label || t('providers.selectModel')}
                  onPress={() => {
                    const currentModel = localSettings.anthropic?.settings?.model;
                    const currentIndex = defaultModels.anthropic.findIndex(m => m.value === currentModel);
                    const nextIndex = (currentIndex + 1) % defaultModels.anthropic.length;
                    updateLocalSettings('anthropic', { model: defaultModels.anthropic[nextIndex].value });
                  }}
                  style={styles.listItem}
                />
              </>
            )}

            {/* Cloud Provider */}
            <TouchableOpacity 
              style={styles.row}
              onPress={() => toggleProvider('cloud')}
            >
              <View style={styles.labelContainer}>
                <Text style={styles.label}>{t('providers.cloud.title')}</Text>
                <Text style={styles.description}>{t('providers.cloud.description')}</Text>
              </View>
              {togglingProviders.has('cloud') ? (
                <ActivityIndicator size="small" style={{ marginRight: 8 }} />
              ) : (
                <Switch
                  value={providerConfigs.cloud?.enabled || false}
                  onValueChange={() => handleProviderToggle('cloud')}
                  disabled={isLoading}
                />
              )}
            </TouchableOpacity>
            {expandedProviders['cloud'] && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.cloud.apiKey')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.cloud?.settings?.apiKey}
                  onChangeText={(value) => updateLocalSettings('cloud', { apiKey: value })}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.cloud.endpoint')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.cloud?.settings?.endpoint}
                  onChangeText={(value) => updateLocalSettings('cloud', { endpoint: value })}
                  autoCapitalize="none"
                />
              </>
            )}

            {/* HuggingFace Provider */}
            <TouchableOpacity 
              style={[styles.row, styles.rowLast]}
              onPress={() => toggleProvider('huggingface')}
            >
              <View style={styles.labelContainer}>
                <Text style={styles.label}>{t('providers.huggingface.title')}</Text>
                <Text style={styles.description}>{t('providers.huggingface.description')}</Text>
              </View>
              {togglingProviders.has('huggingface') ? (
                <ActivityIndicator size="small" style={{ marginRight: 8 }} />
              ) : (
                <Switch
                  value={providerConfigs.huggingface?.enabled || false}
                  onValueChange={() => handleProviderToggle('huggingface')}
                  disabled={isLoading}
                />
              )}
            </TouchableOpacity>
            {expandedProviders['huggingface'] && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.huggingface.apiKey')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.huggingface?.settings?.apiKey}
                  onChangeText={(value) => updateLocalSettings('huggingface', { apiKey: value })}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('providers.huggingface.endpoint')}
                  placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                  value={localSettings.huggingface?.settings?.endpoint}
                  onChangeText={(value) => updateLocalSettings('huggingface', { endpoint: value })}
                  autoCapitalize="none"
                />
                <List.Item
                  title={t('providers.huggingface.model')}
                  description={defaultModels.huggingface.find(m => m.value === localSettings.huggingface?.settings?.model)?.label || t('providers.selectModel')}
                  onPress={() => {
                    const currentModel = localSettings.huggingface?.settings?.model;
                    const currentIndex = defaultModels.huggingface.findIndex(m => m.value === currentModel);
                    const nextIndex = (currentIndex + 1) % defaultModels.huggingface.length;
                    updateLocalSettings('huggingface', { model: defaultModels.huggingface[nextIndex].value });
                  }}
                  style={styles.listItem}
                />
              </>
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}