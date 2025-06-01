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
import { Text, IconButton, List, Switch, Portal, Dialog, TextInput, HelperText, Button, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { useTranslation } from 'react-i18next';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { closeInstance } from '@refinio/one.core/lib/instance.js';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createThemedStyles } from '@src/constants/ThemeStyles';

// Components
import { LanguageSelector } from '@src/components/settings/LanguageSelector';
import { AISettings } from '@src/components/settings/AISettings';
import { AIModelSettings } from '@src/components/settings/AIModelSettings';
import { BackupSection } from '@src/components/settings/BackupSection';
import { DetailedInstanceSettings } from '@src/components/settings/DetailedInstanceSettings';
import { ContactSettings } from '@src/components/settings/ContactSettings';
import { NetworkSettings } from '@src/components/settings/NetworkSettings';
import { DebugTools } from '@src/components/settings/DebugTools.js';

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
  const tCommon = useTranslation('common').t;
  const router = useRouter();
  const { theme, styles: themedStyles, isDarkMode, toggleTheme } = useAppTheme();
  const { providerConfigs, summaryConfig, updateProvider, updateSummary, language, setLanguage, isLoading, error, exportSettings, importSettings } = useSettings();

  // Debug output
  console.log('[Settings] Translation namespace:', 'settings');
  console.log('[Settings] Raw keys:', {
    title: t('settings.title'),
    languageTitle: t('settings.language.title'),
    appearanceTitle: t('settings.appearance.title'),
    aiTitle: t('settings.ai.title'),
    aiModelsTitle: t('settings.ai.models.title')
  });
  
  // Debug AIModelSettings section
  console.log('[Settings] Rendering AI Models section');

  const { instance } = useInstance() as { instance: Model | undefined };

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
          t('settings.user.reset', { defaultValue: 'Reset Account' }),
          t('settings.user.resetError', { defaultValue: 'Failed to reset account' })
        );
      }
    } else {
      Alert.alert(
        t('settings.user.reset', { defaultValue: 'Reset Account' }),
        t('wrongPin', { defaultValue: 'Incorrect PIN' })
      );
    }
  }, [currentPin, pinInput, instance, router, t]);

  if (!theme) {
    return null;
  }

  return (
    <SafeAreaView style={[themedStyles.screenContainer, { backgroundColor: 'transparent' }]} edges={['top']}>
      {/* Custom Header */}
      <View style={{ 
        flexDirection: 'row', 
        alignItems: 'center',
        paddingHorizontal: 16, 
        paddingVertical: 8,
        backgroundColor: 'transparent'
      }}>
        <IconButton
          icon="chevron-left"
          size={24}
          onPress={() => router.back()}
        />
        <Text 
          style={{ 
            flex: 1, 
            fontSize: 20, 
            fontWeight: '600', 
            textAlign: 'center' 
          }}
        >
          {t('settings.title')}
        </Text>
        <IconButton
          icon="home"
          size={24}
          onPress={() => router.push('/(tabs)/home')}
        />
      </View>
      
      <ScrollView 
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 32, backgroundColor: 'transparent' }}
        style={{ backgroundColor: 'transparent' }}
      >
        {error && (
          <HelperText type="error" style={themedStyles.error}>
            {error}
          </HelperText>
        )}

        {/* Appearance Settings */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.appearance.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title={t('settings.appearance.darkMode.title')}
            description={t('settings.appearance.darkMode.description')}
            style={themedStyles.settingsItem}
            right={() => (
              <Switch
                value={isDarkMode}
                onValueChange={toggleTheme}
                disabled={isLoading}
                color={theme.colors.primary}
              />
            )}
          />
        </View>

        {/* Language Settings */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.language.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <LanguageSelector
            selectedLanguage={language}
            onLanguageChange={setLanguage}
            isLoading={isLoading}
          />
        </View>

        {/* Contacts Settings */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('contacts:settings.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <ContactSettings />
        </View>

        {/* Network Settings */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          NETWORK
        </Text>
        <View style={themedStyles.settingsSection}>
          <NetworkSettings />
        </View>

        {/* AI Settings */}
        <View style={themedStyles.settingsSection}>
          <AISettings 
            providerConfigs={providerConfigs}
            summaryConfig={summaryConfig}
            onUpdateProvider={updateProvider}
            onUpdateSummary={updateSummary}
            loading={isLoading}
            error={error || undefined}
          />
        </View>

        {/* AI Models */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.ai.models.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <AIModelSettings key="ai-model-settings-fixed" />
        </View>

        {/* Data Management */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.dataManagement.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title={t('settings.dataManagement.export.title')}
            description={t('settings.dataManagement.export.description')}
            onPress={() => router.push('/(screens)/data-management')}
            left={props => <List.Icon {...props} icon="database-export" />}
            right={props => <List.Icon {...props} icon="chevron-right" />}
          />
        </View>

        {/* Debug Tools (DEV MODE ONLY) */}
        {__DEV__ && (
          <>
            <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
              DEBUG TOOLS (DEV ONLY)
            </Text>
            <View style={themedStyles.settingsSection}>
              <DebugTools />
            </View>
          </>
        )}

        {/* User Actions */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.user.title').toUpperCase()}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title={t('settings.user.logout')}
            description={t('settings.user.logoutDescription', { defaultValue: 'Sign out of your account' })}
            onPress={handleLogout}
            left={props => <List.Icon {...props} icon="logout" />}
          />
          <List.Item
            title={t('settings.user.reset')}
            description={t('settings.user.resetDescription', { defaultValue: 'Delete all data and start fresh' })}
            onPress={handleReset}
            left={props => <List.Icon {...props} icon="delete" />}
          />
        </View>

        {/* Reset PIN Dialog */}
        <Portal>
          <Dialog visible={pinDialogVisible} onDismiss={() => setPinDialogVisible(false)}>
            <Dialog.Title>{t('resetPin.title', { defaultValue: 'Confirm Reset' })}</Dialog.Title>
            <Dialog.Content>
              <Text style={{ marginBottom: 16 }}>
                {t('resetPin.enterPinMessage', { defaultValue: 'Please enter the PIN shown above' })}
              </Text>
              <TextInput
                mode="outlined"
                label={t('resetPin.enterPin', { defaultValue: 'Enter PIN' })}
                value={pinInput}
                onChangeText={setPinInput}
                autoCapitalize="characters"
                maxLength={4}
                autoFocus
              />
            </Dialog.Content>
            <Dialog.Actions>
              <Button onPress={() => setPinDialogVisible(false)}>{tCommon('cancel', { defaultValue: 'Cancel' })}</Button>
              <Button onPress={handlePinConfirm}>{tCommon('confirm', { defaultValue: 'Confirm' })}</Button>
            </Dialog.Actions>
          </Dialog>
        </Portal>
      </ScrollView>
    </SafeAreaView>
  );
} 