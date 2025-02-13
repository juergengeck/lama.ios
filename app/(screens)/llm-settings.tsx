/**
 * LLM Settings Screen
 * 
 * Provides interface for configuring language model providers and settings.
 * Includes:
 * - AI Provider configuration (Cloud, Anthropic, HuggingFace, OpenAI)
 * - Model management (import, download, delete)
 * - General LLM settings (temperature, tokens, etc)
 */

import React, { useState, useCallback } from 'react';
import { ScrollView, View, StyleSheet, Switch, Text, TouchableOpacity, TextInput, useColorScheme } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { useOne } from '@src/providers/app/OneProvider';
import { SafeAreaView } from 'react-native-safe-area-context';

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

interface ProviderConfigs {
  openai?: OpenAIProviderConfig;
  cloud?: CloudProviderConfig;
  anthropic?: AnthropicProviderConfig;
  huggingface?: HuggingFaceProviderConfig;
}

interface AppModel extends BaseModel {
  owner?: {
    email?: string;
  };
}

// Type guards for provider settings
const isOpenAISettings = (settings: any): settings is OpenAISettings => {
  return 'apiKey' in settings && 'model' in settings;
};

const isAnthropicSettings = (settings: any): settings is AnthropicSettings => {
  return 'apiKey' in settings && 'model' in settings && 'email' in settings;
};

const isCloudSettings = (settings: any): settings is CloudLLMSettings => {
  return 'apiKey' in settings && 'endpoint' in settings;
};

const isHuggingFaceSettings = (settings: any): settings is HuggingFaceSettings => {
  return 'apiKey' in settings && 'endpoint' in settings;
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

  const providerConfigs = rawConfigs as ProviderConfigs;
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});

  const canEnableProvider = useCallback((providerId: keyof ProviderConfigs) => {
    const config = providerConfigs[providerId];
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
  }, [providerConfigs]);

  const handleProviderToggle = useCallback((providerId: keyof ProviderConfigs) => {
    const config = providerConfigs[providerId];
    const isEnabled = config?.enabled || false;

    if (isEnabled) {
      // Can always disable
      updateProvider.enable(providerId, { enabled: false });
    } else if (!canEnableProvider(providerId)) {
      // If can't enable, expand the settings
      setExpandedProviders(prev => ({
        ...prev,
        [providerId]: true
      }));
    } else {
      // If can enable, do it
      updateProvider.enable(providerId, { enabled: true });
    }
  }, [providerConfigs, canEnableProvider, updateProvider]);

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
            <Switch
              value={providerConfigs.openai?.enabled || false}
              onValueChange={() => handleProviderToggle('openai')}
              disabled={isLoading}
            />
          </TouchableOpacity>
          {expandedProviders['openai'] && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('providers.openai.apiKey')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.openai?.settings.apiKey}
                onChangeText={(value) => updateProvider.updateSettings('openai', {
                  settings: { ...providerConfigs.openai?.settings, apiKey: value }
                })}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder={t('providers.openai.model')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.openai?.settings.model}
                onChangeText={(value) => updateProvider.updateSettings('openai', {
                  settings: { ...providerConfigs.openai?.settings, model: value }
                })}
                autoCapitalize="none"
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
            <Switch
              value={providerConfigs.anthropic?.enabled || false}
              onValueChange={() => handleProviderToggle('anthropic')}
              disabled={isLoading}
            />
          </TouchableOpacity>
          {expandedProviders['anthropic'] && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('providers.anthropic.apiKey')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.anthropic?.settings.apiKey}
                onChangeText={(value) => updateProvider.updateSettings('anthropic', {
                  settings: { ...providerConfigs.anthropic?.settings, apiKey: value }
                })}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder={t('providers.anthropic.email')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.anthropic?.settings.email || ownerEmail}
                onChangeText={(value) => updateProvider.updateSettings('anthropic', {
                  settings: { ...providerConfigs.anthropic?.settings, email: value }
                })}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />
              <TextInput
                style={styles.input}
                placeholder={t('providers.anthropic.model')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.anthropic?.settings.model}
                onChangeText={(value) => updateProvider.updateSettings('anthropic', {
                  settings: { ...providerConfigs.anthropic?.settings, model: value }
                })}
                autoCapitalize="none"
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
            <Switch
              value={providerConfigs.cloud?.enabled || false}
              onValueChange={() => handleProviderToggle('cloud')}
              disabled={isLoading}
            />
          </TouchableOpacity>
          {expandedProviders['cloud'] && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('providers.cloud.apiKey')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.cloud?.settings.apiKey}
                onChangeText={(value) => updateProvider.updateSettings('cloud', {
                  settings: { ...providerConfigs.cloud?.settings, apiKey: value }
                })}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder={t('providers.cloud.endpoint')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.cloud?.settings.endpoint}
                onChangeText={(value) => updateProvider.updateSettings('cloud', {
                  settings: { ...providerConfigs.cloud?.settings, endpoint: value }
                })}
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
            <Switch
              value={providerConfigs.huggingface?.enabled || false}
              onValueChange={() => handleProviderToggle('huggingface')}
              disabled={isLoading}
            />
          </TouchableOpacity>
          {expandedProviders['huggingface'] && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('providers.huggingface.apiKey')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.huggingface?.settings.apiKey}
                onChangeText={(value) => updateProvider.updateSettings('huggingface', {
                  settings: { ...providerConfigs.huggingface?.settings, apiKey: value }
                })}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder={t('providers.huggingface.endpoint')}
                placeholderTextColor={isDark ? '#98989F' : '#8E8E93'}
                value={providerConfigs.huggingface?.settings.endpoint}
                onChangeText={(value) => updateProvider.updateSettings('huggingface', {
                  settings: { ...providerConfigs.huggingface?.settings, endpoint: value }
                })}
                autoCapitalize="none"
              />
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}