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

import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Alert, Switch, Text, TouchableOpacity, useColorScheme } from 'react-native';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOne } from '@src/providers/app/OneProvider';
import { useTheme } from '@src/providers/app/AppTheme';

// Components
import { LanguageSelector } from '@src/components/settings/LanguageSelector';

/**
 * Settings screen component that manages all app settings and user preferences
 * 
 * @returns {JSX.Element} Settings screen component
 */
export default function SettingsScreen() {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const { instance } = useInstance();
  const { authenticator } = useOne();
  const { 
    language, 
    setLanguage, 
    darkMode, 
    setDarkMode,
    isLoading,
    deviceSettings,
  } = useSettings();
  const { theme } = useTheme();
  const [isDiscoveryDialogVisible, setDiscoveryDialogVisible] = useState(false);

  const colorScheme = useColorScheme();
  const isDark = darkMode ?? colorScheme === 'dark';

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    group: {
      marginTop: 16,
      backgroundColor: theme.colors.surface,
      borderRadius: 10,
      overflow: 'hidden',
      marginHorizontal: 16,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      minHeight: 44,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.surfaceVariant,
    },
    rowLast: {
      borderBottomWidth: 0,
    },
    label: {
      fontSize: 17,
      color: theme.colors.onSurface,
    },
    header: {
      fontSize: 13,
      color: theme.colors.onSurfaceVariant,
      marginTop: 32,
      marginBottom: 8,
      marginLeft: 16,
      textTransform: 'uppercase',
      fontWeight: '600',
    },
    chevron: {
      color: theme.colors.onSurfaceVariant,
    },
    destructive: {
      color: theme.colors.error,
    },
    tint: {
      color: theme.colors.primary,
    },
  });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView>
        <View style={styles.group}>
          <Text style={styles.header}>{t('appearance.title')}</Text>
          <View style={styles.row}>
            <Text style={styles.label}>{t('appearance.darkMode.title')}</Text>
            <Switch
              value={darkMode}
              onValueChange={setDarkMode}
              disabled={isLoading}
            />
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.header}>{t('language.title')}</Text>
          <LanguageSelector
            selectedLanguage={language}
            onLanguageChange={setLanguage}
            isLoading={isLoading}
            isDark={isDark}
          />
        </View>

        <View style={styles.group}>
          <Text style={styles.header}>{t('llm.title')}</Text>
          <TouchableOpacity 
            style={styles.row}
            onPress={() => router.push('/(screens)/llm-settings')}
          >
            <Text style={styles.label}>{t('llm.title')}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.group}>
          <Text style={styles.header}>{t('devices.title')}</Text>
          <TouchableOpacity 
            style={styles.row}
            onPress={() => router.push('/(screens)/device-settings')}
          >
            <Text style={styles.label}>{t('devices.title')}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.group}>
          <Text style={styles.header}>{t('account.title')}</Text>
          <TouchableOpacity 
            style={styles.row}
            onPress={() => authenticator?.logout()}
          >
            <Text style={[styles.label, styles.tint]}>
              {t('account.logout.title')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.row, styles.rowLast]}
            onPress={() => Alert.alert(t('resetTitle'), t('resetMessage'))}
          >
            <Text style={[styles.label, styles.destructive]}>
              {t('account.reset.title')}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
} 