/**
 * LLM Settings Screen
 * 
 * Provides interface for configuring language model providers and settings.
 * Includes:
 * - AI Provider configuration (Cloud, Anthropic, HuggingFace)
 * - Model management (import, download, delete)
 * - General LLM settings (temperature, tokens, etc)
 */

import React from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@src/providers/app/AppTheme';
import { IconButton, Text, List, Surface, Button, Switch, TextInput, HelperText, ActivityIndicator } from 'react-native-paper';
import type { LLMProviderConfig } from '@src/recipes/LLMRecipes';
import { useLLMSettings } from '@src/hooks/ai/useLLMSettings';

export default function LLMSettingsScreen() {
  const { t } = useTranslation('llm');
  const { providerConfigs, updateProvider, error } = useSettings();
  const { theme } = useTheme();
  const router = useRouter();
  const { isLoading, error: llmError } = useLLMSettings();

  const handleProviderToggle = async (providerId: LLMProviderConfig['type'], enabled: boolean) => {
    try {
      await updateProvider.enable(providerId, { enabled });
    } catch (err) {
      console.error(`[LLMSettings] Failed to toggle provider ${providerId}:`, err);
    }
  };

  const handleSettingsUpdate = async (providerId: LLMProviderConfig['type'], settings: any) => {
    try {
      const currentConfig = providerConfigs[providerId];
      if (!currentConfig) return;

      await updateProvider.updateSettings(providerId, {
        type: providerId,
        settings: {
          ...currentConfig.settings,
          ...settings
        }
      });
    } catch (err) {
      console.error(`[LLMSettings] Failed to update provider ${providerId} settings:`, err);
    }
  };

  const styles = StyleSheet.create({
    screenContainer: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    error: {
      marginHorizontal: 16,
      marginBottom: 8,
      color: theme.colors.error,
    },
    settingsSection: {
      marginBottom: 16,
      marginHorizontal: 16,
      backgroundColor: theme.colors.surface,
      borderRadius: 8,
      overflow: 'hidden',
    },
    settingsItem: {
      paddingHorizontal: 16,
    },
    settingsItemLast: {
      borderBottomWidth: 0,
    },
    settingsSectionTitle: {
      marginHorizontal: 16,
      marginVertical: 8,
      color: theme.colors.primary,
    },
    settingsContent: {
      padding: 16,
      paddingTop: 0,
    },
    loader: {
      marginRight: 8,
    }
  });

  return (
    <SafeAreaView style={styles.screenContainer}>
      <Stack.Screen
        options={{
          title: t('title'),
          headerLeft: () => (
            <IconButton
              icon="chevron-left"
              onPress={() => router.back()}
            />
          ),
          headerRight: () => (
            <IconButton
              icon="home"
              onPress={() => router.push('/(tabs)/')}
            />
          ),
        }}
      />
      <ScrollView 
        contentInsetAdjustmentBehavior="automatic"
      >
        {/* AI Providers Section */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('providers.title').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          {/* Cloud Provider */}
          <List.Item
            title={t('providers.cloud.title')}
            description={isLoading ? t('providers.status.initializing') : t('providers.cloud.description')}
            style={styles.settingsItem}
            right={() => (
              isLoading ? (
                <ActivityIndicator style={styles.loader} />
              ) : (
                <Switch
                  value={providerConfigs.cloud?.enabled || false}
                  onValueChange={(enabled) => handleProviderToggle('cloud', enabled)}
                  disabled={isLoading || !providerConfigs.cloud?.settings.apiKey}
                />
              )
            )}
          />
          <View style={styles.settingsContent}>
            <TextInput
              label={t('providers.cloud.apiKey.title')}
              value={providerConfigs.cloud?.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('cloud', { apiKey: value })}
              secureTextEntry
              disabled={isLoading}
            />
            <TextInput
              label={t('providers.cloud.endpoint.title')}
              value={providerConfigs.cloud?.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate('cloud', { endpoint: value })}
              disabled={isLoading}
            />
          </View>

          {/* Anthropic Provider */}
          <List.Item
            title={t('providers.anthropic.title')}
            description={isLoading ? t('providers.status.initializing') : t('providers.anthropic.description')}
            style={styles.settingsItem}
            right={() => (
              isLoading ? (
                <ActivityIndicator style={styles.loader} />
              ) : (
                <Switch
                  value={providerConfigs.anthropic?.enabled || false}
                  onValueChange={(enabled) => handleProviderToggle('anthropic', enabled)}
                  disabled={isLoading || !providerConfigs.anthropic?.settings.apiKey || !providerConfigs.anthropic?.settings.email}
                />
              )
            )}
          />
          <View style={styles.settingsContent}>
            <TextInput
              label={t('providers.anthropic.apiKey.title')}
              value={providerConfigs.anthropic?.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('anthropic', { apiKey: value })}
              secureTextEntry
              disabled={isLoading}
            />
            <TextInput
              label={t('providers.anthropic.email.title')}
              value={providerConfigs.anthropic?.settings.email}
              onChangeText={(value) => handleSettingsUpdate('anthropic', { email: value })}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="email"
              disabled={isLoading}
            />
            <TextInput
              label={t('providers.anthropic.model.title')}
              value={providerConfigs.anthropic?.settings.model}
              onChangeText={(value) => handleSettingsUpdate('anthropic', { model: value })}
              disabled={isLoading}
            />
          </View>

          {/* HuggingFace Provider */}
          <List.Item
            title={t('providers.huggingface.title')}
            description={isLoading ? t('providers.status.initializing') : t('providers.huggingface.description')}
            style={[styles.settingsItem, styles.settingsItemLast]}
            right={() => (
              isLoading ? (
                <ActivityIndicator style={styles.loader} />
              ) : (
                <Switch
                  value={providerConfigs.huggingface?.enabled || false}
                  onValueChange={(enabled) => handleProviderToggle('huggingface', enabled)}
                  disabled={isLoading || !providerConfigs.huggingface?.settings.apiKey}
                />
              )
            )}
          />
          <View style={styles.settingsContent}>
            <TextInput
              label={t('providers.huggingface.apiKey.title')}
              value={providerConfigs.huggingface?.settings.apiKey}
              onChangeText={(value) => handleSettingsUpdate('huggingface', { apiKey: value })}
              secureTextEntry
              disabled={isLoading}
            />
            <TextInput
              label={t('providers.huggingface.endpoint.title')}
              value={providerConfigs.huggingface?.settings.endpoint}
              onChangeText={(value) => handleSettingsUpdate('huggingface', { endpoint: value })}
              disabled={isLoading}
            />
            <TextInput
              label={t('providers.huggingface.model.title')}
              value={providerConfigs.huggingface?.settings.model}
              onChangeText={(value) => handleSettingsUpdate('huggingface', { model: value })}
              disabled={isLoading}
            />
          </View>

          {(error || llmError) && (
            <HelperText type="error" visible={!!(error || llmError)}>
              {error || llmError}
            </HelperText>
          )}
        </View>

        {/* Model Management Section */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('models.title').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          <List.Item
            title={t('models.import.title')}
            description={t('models.import.fromFile')}
            style={styles.settingsItem}
            left={props => <List.Icon {...props} icon="file-import" />}
            onPress={() => {/* Handle import */}}
            disabled={isLoading}
          />
          <List.Item
            title={t('models.import.title')}
            description={t('models.import.fromUrl')}
            style={[styles.settingsItem, styles.settingsItemLast]}
            left={props => <List.Icon {...props} icon="download" />}
            onPress={() => {/* Handle download */}}
            disabled={isLoading}
          />
        </View>

        {/* Recommended Models Section */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('recommended').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          <List.Item
            title="TinyLlama 1.1B"
            description={t('models.parameters') + ": 1.1B"}
            style={styles.settingsItem}
            left={props => <List.Icon {...props} icon="brain" />}
            right={props => <Button mode="outlined" onPress={() => {/* Handle download */}} disabled={isLoading}>
              {t('models.import.fromUrl')}
            </Button>}
          />
          <List.Item
            title="Mistral 7B"
            description={t('models.parameters') + ": 7B"}
            style={[styles.settingsItem, styles.settingsItemLast]}
            left={props => <List.Icon {...props} icon="brain" />}
            right={props => <Button mode="outlined" onPress={() => {/* Handle download */}} disabled={isLoading}>
              {t('models.import.fromUrl')}
            </Button>}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}