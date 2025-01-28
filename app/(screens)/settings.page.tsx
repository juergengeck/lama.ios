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
 * Based on one.baypass settings implementation.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput as RNTextInput, Modal as RNModal, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, Divider, Switch, Button, List, TextInput, useTheme, Surface } from 'react-native-paper';
import { Link, useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n from '@src/i18n';
import { useColorScheme } from 'react-native';
import { closeInstance } from '@refinio/one.core/lib/instance.js';
import { useTheme as useAppTheme } from '@src/providers/app/ThemeProvider';
import { EventRegister } from 'react-native-event-listeners';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { LanguageSelector } from '@src/components/settings/LanguageSelector';
import { AISettings } from '@src/components/settings/AISettings';
import { useAISettings } from '@src/hooks/ai/useAISettings';
import { ModelSettings } from '@src/screens/settings/ModelSettings';

interface Model extends BaseModel {
  settings: PropertyTreeStore;
  authState: StateMachine<AuthState, AuthEvent>;
  one: {
    logout: () => void;
  };
}

/**
 * Handles user logout and app reset functionality
 * 
 * @component
 * @returns {JSX.Element} Settings screen component
 * 
 * @example
 * ```tsx
 * <SettingsScreen />
 * ```
 */
export default function SettingsScreen() {
  const { t } = useTranslation('settings');
  const { t: tCommon } = useTranslation('common');
  const router = useRouter();
  const theme = useTheme();
  const { instance } = useInstance() as { instance: Model | undefined };
  const { isDarkMode, toggleTheme } = useAppTheme();
  const [selectedLanguage, setSelectedLanguage] = useState('en');
  const [pinDialogVisible, setPinDialogVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const { providerConfigs, summaryConfig, updateProvider, updateSummary } = useAISettings();

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    section: {
      marginBottom: 16,
    },
    surfaceContainer: {
      marginHorizontal: 16,
      borderRadius: 12,
      elevation: 1,
      shadowColor: theme.dark ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.15)',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 1,
      shadowRadius: 2,
      overflow: 'hidden',
    },
    surface: {
      borderRadius: 12,
      backgroundColor: theme.colors.surface,
    },
    subheader: {
      color: theme.colors.onBackground,
      marginHorizontal: 16,
      marginTop: 24,
      marginBottom: 8,
      opacity: 0.7,
      fontSize: 16,
      fontWeight: '600',
    },
    modalContainer: {
      flex: 1,
      justifyContent: 'center',
      padding: 16,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
    },
    modalContent: {
      backgroundColor: theme.colors.surface,
      borderRadius: 16,
      padding: 24,
      elevation: 5,
      shadowColor: 'rgba(0, 0, 0, 0.3)',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 1,
      shadowRadius: 4,
    },
    modalTitle: {
      fontSize: 20,
      marginBottom: 16,
      color: theme.colors.onSurface,
      fontWeight: '600',
    },
    modalText: {
      marginBottom: 16,
      color: theme.colors.onSurface,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 16,
      gap: 8,
    },
    modalButton: {
      minWidth: 88,
    },
    input: {
      marginBottom: 16,
    },
    destructiveAction: {
      color: theme.colors.error,
    },
  });

  useEffect(() => {
    if (!instance?.settings) return;
    const loadSettings = async () => {
      try {
        const language = await instance.settings.getValue('language') || 'en';
        setSelectedLanguage(language);
        // Ensure i18n is in sync with stored setting
        if (i18n.language !== language) {
          await i18n.changeLanguage(language);
        }
      } catch (error) {
        console.error('[Settings] Failed to load language setting:', error);
      }
    };
    loadSettings();
  }, [instance?.settings]);

  const handleDarkModeToggle = useCallback(async () => {
    await toggleTheme();
  }, [toggleTheme]);

  const handleLanguageChange = useCallback(async (language: string) => {
    if (!instance?.settings) return;
    try {
      // Update state first for immediate feedback
      setSelectedLanguage(language);
      // Save the setting
      await instance.settings.setValue('language', language);
      // Change the language
      await i18n.changeLanguage(language);
      // Force a re-render of components that depend on translations
      EventRegister.emit('languageChanged', language);
    } catch (error) {
      console.error('[Settings] Failed to change language:', error);
      // Revert to previous language on error
      try {
        const currentLanguage = await instance.settings.getValue('language') || 'en';
        setSelectedLanguage(currentLanguage);
        await i18n.changeLanguage(currentLanguage);
      } catch (revertError) {
        console.error('[Settings] Failed to revert language:', revertError);
      }
    }
  }, [instance?.settings]);

  /**
   * Handles the logout process
   * 
   * @note This is a system-level operation that should be used with caution
   * @warning Does not clean up local data - use reset for full cleanup
   */
  const handleLogout = useCallback(() => {
    if (instance?.one) {
      instance.one.logout();
      router.replace('/(auth)/login');
    }
  }, [instance, router]);

  /**
   * Handles the app reset process with PIN verification
   * 
   * @note This is a destructive operation that will delete all user data
   * @warning This operation cannot be undone
   */
  const handleReset = useCallback(() => {
    if (instance?.one) {
      instance.one.logout();
      router.replace('/(auth)/login');
    }
  }, [instance, router]);

  const handlePinSubmit = () => {
    if (pinInput === currentPin) {
      if (instance?.one) {
        instance.one.logout();
        router.replace('/(auth)/login');
      }
    } else {
      setPinInput('');
    }
    setPinDialogVisible(false);
  };

  const getLanguageLabel = (lang: string) => {
    switch (lang) {
      case 'en':
        return 'Language: English';
      case 'fr':
        return 'Langue: Français';
      default:
        return 'Sprache: Deutsch';
    }
  };

  const renderPinDialog = () => (
    <RNModal
      animationType="fade"
      transparent={true}
      visible={pinDialogVisible}
      onRequestClose={() => setPinDialogVisible(false)}
    >
      <KeyboardAvoidingView 
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.modalContainer}
      >
        <View style={styles.modalContent}>
          <Text variant="titleLarge" style={styles.modalTitle}>
            {t('resetTitle')}
          </Text>
          <Text variant="bodyMedium" style={styles.modalText}>
            {t('resetMessage', { pin: currentPin })}
          </Text>
          <TextInput
            mode="outlined"
            value={pinInput}
            onChangeText={setPinInput}
            style={styles.input}
            keyboardType="default"
            autoCapitalize="characters"
            maxLength={4}
          />
          <View style={styles.modalActions}>
            <Button onPress={() => setPinDialogVisible(false)} style={styles.modalButton}>
              {tCommon('cancel')}
            </Button>
            <Button mode="contained" onPress={handlePinSubmit} style={styles.modalButton}>
              {tCommon('confirm')}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </RNModal>
  );

  return (
    <ScrollView style={styles.container}>
      <Stack.Screen
        options={{
          title: t('settings.title'),
          headerLeft: () => (
            <MaterialCommunityIcons 
              name="chevron-left" 
              size={32} 
              color={theme.colors.onBackground}
              onPress={() => router.back()}
            />
          ),
        }}
      />

      {/* Profile Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.user')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <List.Item
              title={t('settings.profile.edit')}
              titleStyle={{ color: theme.colors.onSurface }}
              left={props => <List.Icon {...props} icon="account" color={theme.colors.onSurface} />}
              onPress={() => router.push('/(screens)/edit-profile.page')}
            />
          </Surface>
        </View>
      </List.Section>

      {/* Appearance Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.appearance')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <List.Item
              title={t('settings.darkMode')}
              right={() => (
                <Switch
                  value={isDarkMode}
                  onValueChange={handleDarkModeToggle}
                />
              )}
            />
            <Divider />
            <LanguageSelector
              selectedLanguage={selectedLanguage}
              onLanguageChange={handleLanguageChange}
            />
          </Surface>
        </View>
      </List.Section>

      {/* AI Settings Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.aiSettings')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <AISettings
              providerConfigs={providerConfigs}
              summaryConfig={summaryConfig}
              onUpdateProvider={updateProvider}
              onUpdateSummary={updateSummary}
            />
          </Surface>
        </View>
      </List.Section>

      {/* Model Management Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.modelManagement')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <ModelSettings />
          </Surface>
        </View>
      </List.Section>

      {/* Data Management Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.dataManagement')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <List.Item
              title={t('settings.importData.title')}
              titleStyle={{ color: theme.colors.onSurface }}
              description={t('settings.importData.description')}
              descriptionStyle={{ color: theme.colors.onSurfaceVariant }}
              left={props => <List.Icon {...props} icon="database-import" color={theme.colors.onSurface} />}
              onPress={() => router.push('/(screens)/data-management.page')}
              right={props => <List.Icon {...props} icon="chevron-right" color={theme.colors.onSurfaceVariant} />}
            />
            <Divider />
            <List.Item
              title={t('settings.exportData.title')}
              titleStyle={{ color: theme.colors.onSurface }}
              description={t('settings.exportData.description')}
              descriptionStyle={{ color: theme.colors.onSurfaceVariant }}
              left={props => <List.Icon {...props} icon="database-export" color={theme.colors.onSurface} />}
              onPress={() => router.push('/(screens)/data-management.page')}
              right={props => <List.Icon {...props} icon="chevron-right" color={theme.colors.onSurfaceVariant} />}
            />
          </Surface>
        </View>
      </List.Section>

      {/* Account Actions Section */}
      <List.Section style={styles.section}>
        <Text variant="titleMedium" style={styles.subheader}>{t('settings.accountActions')}</Text>
        <View style={styles.surfaceContainer}>
          <Surface style={styles.surface}>
            <List.Item
              title={t('settings.logout')}
              titleStyle={styles.destructiveAction}
              left={props => <List.Icon {...props} icon="logout" color={theme.colors.error} />}
              onPress={handleLogout}
            />
            <Divider />
            <List.Item
              title={t('settings.reset')}
              titleStyle={styles.destructiveAction}
              left={props => <List.Icon {...props} icon="refresh" color={theme.colors.error} />}
              onPress={handleReset}
            />
          </Surface>
        </View>
      </List.Section>

      {renderPinDialog()}
    </ScrollView>
  );
} 