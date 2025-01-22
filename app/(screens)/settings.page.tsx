/**
 * Settings Screen Component
 * 
 * Displays and manages user settings including:
 * - Profile management
 * - Appearance settings (dark mode)
 * - Language selection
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

import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput, Modal } from 'react-native';
import { Text, Divider, Switch, RadioButton, Button } from 'react-native-paper';
import { Link, useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n from '@src/i18n';
import { useColorScheme } from 'react-native';
import { closeInstance } from '@refinio/one.core/lib/instance.js';
import { EventRegister } from 'react-native-event-listeners';
import type Model from '@src/digionko/model/Model';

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
  const { t: tSettings } = useTranslation('settings');
  const { t: tCommon } = useTranslation('common');
  const { instance } = useInstance();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('de');
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [currentPin, setCurrentPin] = useState('');

  useEffect(() => {
    if (!instance?.settings) return;
    
    // Load settings from PropertyTreeStore
    const loadSettings = async () => {
      const darkMode = instance.settings.getValue('darkMode') === 'true';
      const language = instance.settings.getValue('language') || 'de';
      setIsDarkMode(darkMode);
      setSelectedLanguage(language);
      await i18n.changeLanguage(language);
    };
    loadSettings();
  }, [instance?.settings]);

  const handleDarkModeToggle = async () => {
    if (!instance?.settings) return;
    
    const newDarkMode = !isDarkMode;
    await instance.settings.setValue('darkMode', newDarkMode.toString());
    setIsDarkMode(newDarkMode);
    EventRegister.emit('changeTheme', newDarkMode);
  };

  const handleLanguageChange = async (language: string) => {
    if (!instance?.settings) return;
    
    await instance.settings.setValue('language', language);
    setSelectedLanguage(language);
    await i18n.changeLanguage(language);
  };

  /**
   * Handles the logout process
   * 
   * @note This is a system-level operation that should be used with caution
   * @warning Does not clean up local data - use reset for full cleanup
   */
  const handleLogout = () => {
    if (instance?.one) {
      instance.one.logout();
      router.replace('/(auth)/login');
    }
  };

  /**
   * Handles the app reset process with PIN verification
   * 
   * @note This is a destructive operation that will delete all user data
   * @warning This operation cannot be undone
   */
  const handleReset = () => {
    const pin = Math.floor(Math.random() * 9000 + 1000).toString();
    setCurrentPin(pin);
    Alert.alert(
      tSettings('resetTitle'),
      tSettings('resetMessage', { pin }),
      [
        {
          text: tCommon('cancel'),
          style: 'cancel',
        },
        {
          text: tCommon('confirm'),
          onPress: () => setPinModalVisible(true),
        },
      ]
    );
  };

  const handlePinSubmit = async () => {
    if (pinInput === currentPin) {
      if (instance?.one) {
        try {
          await instance.one.logoutAndErase();
          router.replace('/');
        } catch (error: unknown) {
          if (error instanceof Error && error.message.includes("InvalidStateError: Failed to read the 'result' property from 'IDBRequest'")) {
            instance.one.authState.triggerEvent('logout_done');
          } else {
            throw error;
          }
        }
      }
    } else {
      Alert.alert(
        tSettings('error'),
        tSettings('wrongPin'),
        [{ text: tCommon('ok') }]
      );
    }
    setPinModalVisible(false);
    setPinInput('');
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

  return (
    <>
      <ScrollView style={styles.container}>
        <Stack.Screen
          options={{
            title: tSettings('title'),
            headerLargeTitle: false,
            headerLeft: () => (
              <MaterialCommunityIcons 
                name="chevron-left" 
                size={32} 
                color="#333" 
                onPress={() => router.back()}
              />
            ),
          }}
        />
        
        <View style={styles.section}>
          <Text variant="headlineMedium" style={styles.title}>
            {tSettings('title')}
          </Text>
        </View>
        <Divider />
        
        {/* Profile Section */}
        <View style={styles.section}>
          <Link href="/(screens)/edit-profile.page" style={styles.link}>
            <MaterialCommunityIcons name="account-edit" size={24} color="#666" />
            <Text style={styles.linkText}>{tSettings('editProfile')}</Text>
          </Link>
        </View>
        <Divider />

        {/* Appearance Section */}
        <View style={styles.section}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            {tSettings('appearance')}
          </Text>
          <View style={styles.settingItem}>
            <Text style={styles.settingLabel}>{tSettings('darkMode')}</Text>
            <Switch value={isDarkMode} onValueChange={handleDarkModeToggle} />
          </View>
        </View>
        <Divider />

        {/* Language Section */}
        <View style={styles.section}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            {tSettings('language')}
          </Text>
          <RadioButton.Group onValueChange={handleLanguageChange} value={selectedLanguage}>
            <TouchableOpacity 
              style={styles.settingItem} 
              onPress={() => handleLanguageChange('de')}
            >
              <Text style={[styles.settingLabel, selectedLanguage === 'de' && styles.selectedLanguage]}>
                {getLanguageLabel('de')}
              </Text>
              <RadioButton value="de" />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.settingItem} 
              onPress={() => handleLanguageChange('en')}
            >
              <Text style={[styles.settingLabel, selectedLanguage === 'en' && styles.selectedLanguage]}>
                {getLanguageLabel('en')}
              </Text>
              <RadioButton value="en" />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.settingItem} 
              onPress={() => handleLanguageChange('fr')}
            >
              <Text style={[styles.settingLabel, selectedLanguage === 'fr' && styles.selectedLanguage]}>
                {getLanguageLabel('fr')}
              </Text>
              <RadioButton value="fr" />
            </TouchableOpacity>
          </RadioButton.Group>
        </View>
        <Divider />

        {/* Data Management Section */}
        <View style={styles.section}>
          <Link href="/(screens)/data-management.page" style={styles.link}>
            <MaterialCommunityIcons name="database" size={24} color="#666" />
            <Text style={styles.linkText}>{tSettings('dataManagement')}</Text>
          </Link>
        </View>
        <Divider />

        {/* Account Actions Section */}
        <View style={styles.section}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            {tSettings('accountActions')}
          </Text>
          
          <TouchableOpacity 
            style={[styles.actionButton, styles.logoutButton]}
            onPress={handleLogout}
          >
            <MaterialCommunityIcons name="logout" size={24} color="#fff" />
            <Text style={styles.actionButtonText}>{tSettings('logout')}</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.actionButton, styles.resetButton]}
            onPress={handleReset}
          >
            <MaterialCommunityIcons name="refresh" size={24} color="#fff" />
            <Text style={styles.actionButtonText}>{tSettings('reset')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal
        visible={pinModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <Text>{tSettings('enterPinMessage')}</Text>
            <TextInput
              style={styles.pinInput}
              value={pinInput}
              onChangeText={setPinInput}
              keyboardType="numeric"
              maxLength={4}
              secureTextEntry
            />
            <View style={styles.modalButtons}>
              <Button onPress={() => setPinModalVisible(false)}>
                {tCommon('cancel')}
              </Button>
              <Button onPress={handlePinSubmit}>
                {tCommon('confirm')}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8f8',
  },
  section: {
    padding: 16,
  },
  title: {
    marginBottom: 8,
  },
  sectionTitle: {
    marginBottom: 16,
    color: '#333',
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  linkText: {
    marginLeft: 12,
    fontSize: 16,
    color: '#333',
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  settingLabel: {
    fontSize: 16,
    color: '#333',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    marginVertical: 8,
  },
  logoutButton: {
    backgroundColor: '#2196F3',
  },
  resetButton: {
    backgroundColor: '#f44336',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    marginLeft: 12,
    fontWeight: '500',
  },
  selectedLanguage: {
    fontWeight: '600',
    color: '#004397', // Using the app's primary blue color
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 8,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  pinInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 4,
    padding: 10,
    marginBottom: 20,
    fontSize: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
}); 