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
import { ScrollView, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@src/providers/app/AppTheme';
import { IconButton, Text, List, Surface, Button, Switch, TextInput, HelperText } from 'react-native-paper';
import type { LLMProviderConfig } from '@src/recipes/LLMRecipes';

export default function LLMSettingsScreen() {
  const { t } = useTranslation('llm');
  const { providerConfigs, updateProvider, isLoading, error } = useSettings();
  const { styles: themedStyles, theme } = useTheme();
  const router = useRouter();

  const handleProviderToggle = async (providerId: LLMProviderConfig['type'], enabled: boolean) => {
    try {
      await updateProvider.enable(providerId, { enabled });
    } catch (err) {
      console.error(`[LLMSettings] Failed to toggle provider ${providerId}:`, err);
    }
  };

  const handleSettingsUpdate = async (providerId: LLMProviderConfig['type'], settings: any) => {
    try {
      await updateProvider.updateSettings(providerId, {
        type: providerId,
        settings: {
          ...providerConfigs[providerId].settings,
          ...settings
        }
      });
    } catch (err) {
      console.error(`[LLMSettings] Failed to update provider ${providerId} settings:`, err);
    }
  };

  return (
    <SafeAreaView style={themedStyles.screenContainer}>
      <Stack.Screen
        options={{
          title: t('title'),
          headerLeft: () => (
            <IconButton
              icon="chevron-left"
              onPress={() => router.back()}
            />
          ),
        }}
      />
      <ScrollView 
        contentInsetAdjustmentBehavior="automatic"
      >
        {/* AI Providers Section */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('providers.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          {/* Cloud Provider */}
          <List.Item
            title={t('providers.cloud.title')}
            description={t('providers.cloud.description')}
            style={themedStyles.settingsItem}
            right={() => (
              <Switch
                value={providerConfigs.cloud?.enabled || false}
                onValueChange={(enabled) => handleProviderToggle('cloud', enabled)}
                disabled={isLoading}
              />
            )}
          />
          {providerConfigs.cloud?.enabled && (
            <View style={themedStyles.settingsContent}>
              <TextInput
                label={t('providers.cloud.apiKey.title')}
                value={providerConfigs.cloud.settings.apiKey}
                onChangeText={(value) => handleSettingsUpdate('cloud', { apiKey: value })}
                secureTextEntry
                disabled={isLoading}
              />
              <TextInput
                label={t('providers.cloud.endpoint.title')}
                value={providerConfigs.cloud.settings.endpoint}
                onChangeText={(value) => handleSettingsUpdate('cloud', { endpoint: value })}
                disabled={isLoading}
              />
            </View>
          )}

          {/* Anthropic Provider */}
          <List.Item
            title={t('providers.anthropic.title')}
            description={t('providers.anthropic.description')}
            style={themedStyles.settingsItem}
            right={() => (
              <Switch
                value={providerConfigs.anthropic?.enabled || false}
                onValueChange={(enabled) => handleProviderToggle('anthropic', enabled)}
                disabled={isLoading}
              />
            )}
          />
          {providerConfigs.anthropic?.enabled && (
            <View style={themedStyles.settingsContent}>
              <TextInput
                label={t('providers.anthropic.apiKey.title')}
                value={providerConfigs.anthropic.settings.apiKey}
                onChangeText={(value) => handleSettingsUpdate('anthropic', { apiKey: value })}
                secureTextEntry
                disabled={isLoading}
              />
              <TextInput
                label={t('providers.anthropic.model.title')}
                value={providerConfigs.anthropic.settings.model}
                onChangeText={(value) => handleSettingsUpdate('anthropic', { model: value })}
                disabled={isLoading}
              />
            </View>
          )}

          {/* HuggingFace Provider */}
          <List.Item
            title={t('providers.huggingface.title')}
            description={t('providers.huggingface.description')}
            style={[themedStyles.settingsItem, themedStyles.settingsItemLast]}
            right={() => (
              <Switch
                value={providerConfigs.huggingface?.enabled || false}
                onValueChange={(enabled) => handleProviderToggle('huggingface', enabled)}
                disabled={isLoading}
              />
            )}
          />
          {providerConfigs.huggingface?.enabled && (
            <View style={themedStyles.settingsContent}>
              <TextInput
                label={t('providers.huggingface.apiKey.title')}
                value={providerConfigs.huggingface.settings.apiKey}
                onChangeText={(value) => handleSettingsUpdate('huggingface', { apiKey: value })}
                secureTextEntry
                disabled={isLoading}
              />
              <TextInput
                label={t('providers.huggingface.endpoint.title')}
                value={providerConfigs.huggingface.settings.endpoint}
                onChangeText={(value) => handleSettingsUpdate('huggingface', { endpoint: value })}
                disabled={isLoading}
              />
              <TextInput
                label={t('providers.huggingface.model.title')}
                value={providerConfigs.huggingface.settings.model}
                onChangeText={(value) => handleSettingsUpdate('huggingface', { model: value })}
                disabled={isLoading}
              />
            </View>
          )}

          {error && (
            <HelperText type="error" visible={!!error}>
              {error}
            </HelperText>
          )}
        </View>

        {/* Model Management Section */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('models.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title={t('models.import.title')}
            description={t('models.import.fromFile')}
            style={themedStyles.settingsItem}
            left={props => <List.Icon {...props} icon="file-import" />}
            onPress={() => {/* Handle import */}}
          />
          <List.Item
            title={t('models.import.title')}
            description={t('models.import.fromUrl')}
            style={[themedStyles.settingsItem, themedStyles.settingsItemLast]}
            left={props => <List.Icon {...props} icon="download" />}
            onPress={() => {/* Handle download */}}
          />
        </View>

        {/* Recommended Models Section */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('recommended').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title="TinyLlama 1.1B"
            description={t('models.parameters') + ": 1.1B"}
            style={themedStyles.settingsItem}
            left={props => <List.Icon {...props} icon="brain" />}
            right={props => <Button mode="outlined" onPress={() => {/* Handle download */}}>
              {t('models.import.fromUrl')}
            </Button>}
          />
          <List.Item
            title="Mistral 7B"
            description={t('models.parameters') + ": 7B"}
            style={[themedStyles.settingsItem, themedStyles.settingsItemLast]}
            left={props => <List.Icon {...props} icon="brain" />}
            right={props => <Button mode="outlined" onPress={() => {/* Handle download */}}>
              {t('models.import.fromUrl')}
            </Button>}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
} 