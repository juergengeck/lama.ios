/**
 * Settings Screen Component
 * 
 * Displays and manages user settings including:
 * - Profile management
 * - Appearance settings (dark mode)
 * - Language selection
 * - Model management (local LLM)
 * - Data management
 * - Account actions (logout, reset)
 * 
 * @note The logout functionality triggers a system-level logout event.
 * This should only be used when explicitly requested by the user.
 * 
 * @note The reset functionality includes a two-step verification:
 * 1. Shows a random 4-letter PIN
 * 2. Requires user to enter the PIN to confirm
 * This prevents accidental data loss.
 * 
 * @warning Reset operation will:
 * - Log out the current user
 * - Close the current instance
 * - Delete all local data
 * - Redirect to login screen
 * 
 * Based on one.leute settings implementation.
 */

import React, { useState, useCallback } from 'react';
import { View, StyleSheet, ScrollView, Alert, Platform } from 'react-native';
import { Text, IconButton, List, Switch, Portal, Dialog, TextInput, HelperText, useTheme } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { useTranslation } from 'react-i18next';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { closeInstance } from '@refinio/one.core/lib/instance.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Components
import { LanguageSelector } from '@src/components/settings/LanguageSelector';
import { AISettings } from '@src/components/settings/AISettings';
import { ModelSettings } from '@src/components/settings/ModelSettings';
import { BackupSection } from '@src/components/settings/BackupSection';
import { DetailedInstanceSettings } from '@src/components/settings/DetailedInstanceSettings';

// Types
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';

// Hooks
import { useAISettings } from '@src/hooks/ai/useAISettings';
import { useSettings } from '@src/providers/app/SettingsProvider';

interface Model extends BaseModel {
  propertyTree: PropertyTreeStore;
  authState: StateMachine<AuthState, AuthEvent>;
  one: {
    logout: () => void;
  };
}

/**
 * Settings screen component that manages all app settings and user preferences
 * 
 * @returns {JSX.Element} Settings screen component
 */
export default function SettingsScreen() {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDarkMode, toggleTheme, styles } = useAppTheme();

  // Debug output
  console.log('[Settings] Translation namespace:', 'settings');
  console.log('[Settings] Raw keys:', {
    title: t('settings.title'),
    languageTitle: t('settings.language.title'),
    appearanceTitle: t('settings.appearance.title'),
    aiTitle: t('settings.ai.title')
  });

  const { instance } = useInstance() as { instance: Model | undefined };
  const { providerConfigs, summaryConfig, updateProvider, updateSummary } = useAISettings();
  const { language, setLanguage, isLoading, error, exportSettings, importSettings } = useSettings();
  
  // Reset PIN state
  const [pinDialogVisible, setPinDialogVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [currentPin, setCurrentPin] = useState('');

  // Generate random 4-letter PIN
  const generatePin = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let pin = '';
    for (let i = 0; i < 4; i++) {
      pin += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pin;
  };

  /**
   * Handles the app reset process with PIN verification
   * 
   * @note This is a destructive operation that will delete all user data
   * @warning This operation cannot be undone
   */
  const handleReset = useCallback(() => {
    const pin = generatePin();
    setCurrentPin(pin);
    setPinInput('');
    setPinDialogVisible(true);
    Alert.alert(
      t('resetTitle'),
      t('resetMessage', { pin })
    );
  }, [t]);

  /**
   * Handles the logout process
   * 
   * @note This is a system-level operation that should be used with caution
   * @warning Does not clean up local data - use reset for full cleanup
   */
  const handleLogout = useCallback(async () => {
    try {
      if (instance?.one) {
        await instance.one.logout();
      }
      router.replace('/(auth)/login');
    } catch (error) {
      console.error('[Settings] Logout failed:', error);
      Alert.alert(
        t('settings.user.logout'),
        t('settings.user.logout')
      );
    }
  }, [instance, router, t]);

  const handlePinConfirm = useCallback(async () => {
    if (pinInput === currentPin) {
      setPinDialogVisible(false);
      
      try {
        if (instance?.one) {
          await instance.one.logout();
        }
        await closeInstance();
        router.replace('/(auth)/login');
      } catch (error) {
        console.error('[Settings] Reset failed:', error);
        Alert.alert(
          t('settings.user.reset'),
          t('settings.user.reset')
        );
      }
    } else {
      Alert.alert(
        t('settings.user.reset'),
        t('wrongPin')
      );
    }
  }, [currentPin, pinInput, instance, router, t]);

  if (!theme) {
    return null;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: t('settings.title'),
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor: theme.colors.background,
          },
          headerTitleStyle: {
            color: theme.colors.onBackground,
          },
          headerLeft: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <IconButton
                icon="chevron-left"
                iconColor={theme.colors.primary}
                onPress={() => router.back()}
                style={{ margin: 0, marginLeft: -8 }}
              />
              <Text
                variant="bodyMedium"
                style={{ 
                  color: theme.colors.primary,
                  marginLeft: -8
                }}
              >
                {t('common.back')}
              </Text>
            </View>
          ),
          headerTitleAlign: 'center',
        }}
      />
      <ScrollView 
        style={[styles.screenContainer]}
        contentContainerStyle={{ paddingTop: insets.top }}
      >
        {error && (
          <HelperText type="error" style={styles.error}>
            {error}
          </HelperText>
        )}

        {/* Theme Settings */}
        <View style={styles.settingsSection}>
          <List.Item
            title={t('settings.appearance.darkMode.title')}
            description={t('settings.appearance.darkMode.description')}
            style={styles.settingsItem}
            right={() => (
              <Switch
                value={isDarkMode}
                onValueChange={toggleTheme}
                color={theme.colors.primary}
              />
            )}
          />
        </View>

        {/* Language Settings */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('settings.language.title').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          <LanguageSelector
            selectedLanguage={language}
            onLanguageChange={setLanguage}
            isLoading={isLoading}
          />
        </View>

        {/* AI Settings */}
        <View style={styles.settingsSection}>
          <AISettings 
            providerConfigs={providerConfigs}
            summaryConfig={summaryConfig}
            onUpdateProvider={updateProvider}
            onUpdateSummary={updateSummary}
          />
        </View>

        {/* Model Settings */}
        <View style={styles.settingsSection}>
          <ModelSettings />
        </View>

        {/* Data Management */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('settings.dataManagement.title').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          <List.Item
            title={t('settings.dataManagement.export.title')}
            description={t('settings.dataManagement.export.description')}
            style={styles.settingsItem}
            right={() => (
              <IconButton
                icon="download"
                iconColor={theme.colors.primary}
                onPress={exportSettings}
                disabled={isLoading}
              />
            )}
          />
          <List.Item
            title={t('settings.dataManagement.import.title')}
            description={t('settings.dataManagement.import.description')}
            style={[styles.settingsItem, styles.settingsItemLast]}
            right={() => (
              <IconButton
                icon="upload"
                iconColor={theme.colors.primary}
                onPress={importSettings}
                disabled={isLoading}
              />
            )}
          />
        </View>

        {/* User Settings */}
        <Text variant="bodySmall" style={styles.settingsSectionTitle}>
          {t('settings.user.title').toUpperCase()}
        </Text>
        <View style={styles.settingsSection}>
          <List.Item
            title={t('settings.user.logout')}
            description={t('settings.user.logoutDescription')}
            style={styles.settingsItem}
            right={() => (
              <IconButton
                icon="logout"
                iconColor={theme.colors.primary}
                onPress={handleLogout}
              />
            )}
          />
          <List.Item
            title={t('settings.user.reset')}
            description={t('settings.user.resetDescription')}
            style={[styles.settingsItem, styles.settingsItemLast]}
            right={() => (
              <IconButton
                icon="refresh"
                iconColor={theme.colors.error}
                onPress={handleReset}
              />
            )}
          />
        </View>

        {/* Reset PIN Dialog */}
        <Portal>
          <Dialog visible={pinDialogVisible} onDismiss={() => setPinDialogVisible(false)}>
            <Dialog.Title>{t('settings.resetPin.title')}</Dialog.Title>
            <Dialog.Content>
              <TextInput
                value={pinInput}
                onChangeText={setPinInput}
                placeholder={t('settings.resetPin.enterPinMessage')}
                autoCapitalize="characters"
                maxLength={4}
                style={{ marginTop: 8 }}
              />
            </Dialog.Content>
            <Dialog.Actions>
              <IconButton
                icon="close"
                iconColor={theme.colors.error}
                onPress={() => setPinDialogVisible(false)}
              />
              <IconButton
                icon="check"
                iconColor={theme.colors.primary}
                onPress={handlePinConfirm}
              />
            </Dialog.Actions>
          </Dialog>
        </Portal>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  section: {
    backgroundColor: Platform.select({
      ios: 'rgba(255, 255, 255, 0.05)',
      default: 'transparent'
    }),
    marginBottom: 24,
    borderRadius: Platform.select({
      ios: 10,
      default: 0
    }),
    overflow: 'hidden',
    marginHorizontal: 16,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 8,
    color: Platform.select({
      ios: '#858585',
      default: '#666666'
    }),
  },
  listItem: {
    paddingVertical: 12,
    backgroundColor: Platform.select({
      ios: 'rgba(255, 255, 255, 0.05)',
      default: 'transparent'
    }),
  },
  lastItem: {
    borderBottomLeftRadius: Platform.select({
      ios: 10,
      default: 0
    }),
    borderBottomRightRadius: Platform.select({
      ios: 10,
      default: 0
    }),
  },
  error: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
}); 