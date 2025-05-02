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
import { ScreenLayout } from '@src/components/layout';

// Components
import { LanguageSelector } from '@src/components/settings/LanguageSelector';
import { AISettings } from '@src/components/settings/AISettings';
import { AIModelSettings } from '@src/components/settings/AIModelSettings';
import { BackupSection } from '@src/components/settings/BackupSection';
import { DetailedInstanceSettings } from '@src/components/settings/DetailedInstanceSettings';
import { ContactSettings } from '@src/components/settings/ContactSettings';
import { NetworkSettings } from '@src/components/settings/NetworkSettings';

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
  const { t: tCommon } = useTranslation('common');
  
  const router = useRouter();
  const { theme, styles: themeStyles } = useAppTheme();
  const { instance } = useInstance() as { instance: Model };
  
  // Use the hooks for settings
  const { isDarkMode, toggleTheme, isLoading, error } = useSettings();
  const { language, setLanguage } = useSettings();
  const { providerConfigs, summaryConfig, updateProvider, updateSummary } = useAISettings();
  
  // PIN dialog state for reset confirmation
  const [pinDialogVisible, setPinDialogVisible] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  
  // Generate a random 4-letter pin for confirmation
  const generatePin = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Omitting similar looking characters
    let pin = '';
    for (let i = 0; i < 4; i++) {
      pin += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pin;
  };
  
  // Handle the logout operation
  const handleLogout = useCallback(async () => {
    try {
      // Confirm with user
      Alert.alert(
        tCommon('confirm'),
        t('settings.user.logoutConfirm'),
        [
          { text: tCommon('cancel'), style: 'cancel' },
          {
            text: tCommon('confirm'),
            style: 'destructive',
            onPress: async () => {
              try {
                if (instance && instance.one) {
                  await instance.one.logout();
                  console.log('Logout successful');
                } else {
                  console.error('No instance available for logout');
                }
              } catch (error) {
                console.error('Logout error:', error);
                Alert.alert(t('settings.user.logout'), t('settings.user.logoutError'));
              }
            }
          }
        ]
      );
    } catch (error) {
      console.error('Error in logout process:', error);
      Alert.alert(t('settings.user.logout'), t('settings.user.logoutError'));
    }
  }, [instance, t, tCommon]);
  
  // Handle the reset operation (show PIN confirmation)
  const handleReset = useCallback(() => {
    const pin = generatePin();
    setCurrentPin(pin);
    setPinInput('');
    
    Alert.alert(
      t('settings.user.reset'),
      t('settings.user.resetConfirm', { defaultValue: 'This will delete all your data. Enter this PIN to confirm: {{pin}}' }, { pin }),
      [
        { text: tCommon('cancel'), style: 'cancel' },
        { 
          text: tCommon('continue'), 
          style: 'destructive',
          onPress: () => setPinDialogVisible(true)
        }
      ]
    );
  }, [t, tCommon]);
  
  // Handle the PIN confirmation for reset
  const handlePinConfirm = useCallback(async () => {
    if (pinInput.toUpperCase() === currentPin) {
      setPinDialogVisible(false);
      
      try {
        if (instance) {
          await closeInstance();
          router.replace('/(auth)');
        }
      } catch (error) {
        console.error('Reset error:', error);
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

  // Create local styles with theme
  const themedStyles = createThemedStyles(theme);

  return (
    <ScreenLayout transparentBackground>
      <ScrollView 
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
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

        {/* AI Settings - updated to link to dedicated screen */}
        <Text variant="bodySmall" style={themedStyles.settingsSectionTitle}>
          {t('settings.ai.title', { defaultValue: 'AI SETTINGS' })}
        </Text>
        <View style={themedStyles.settingsSection}>
          <List.Item
            title={t('settings.ai.title', { defaultValue: 'AI Settings' })}
            description={t('settings.ai.description', { defaultValue: 'Configure AI providers, models, and summary settings' })}
            onPress={() => router.push('/(screens)/ai-settings')}
            left={props => <List.Icon {...props} icon="robot" />}
            right={props => <List.Icon {...props} icon="chevron-right" />}
          />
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
    </ScreenLayout>
  );
} 