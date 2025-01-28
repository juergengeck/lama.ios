import React from 'react';
import { View, StyleSheet } from 'react-native';
import { List, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/Button';
import { supportedLanguages } from '@src/i18n';

interface LanguageSelectorProps {
  selectedLanguage: string;
  onLanguageChange: (language: string) => void;
}

export function LanguageSelector({ selectedLanguage, onLanguageChange }: LanguageSelectorProps) {
  const { t, i18n } = useTranslation('settings');
  const theme = useTheme();

  const languages = [
    { code: 'en', name: t('settings.language.en'), icon: '🇬🇧' },
    { code: 'de', name: t('settings.language.de'), icon: '🇩🇪' },
    { code: 'fr', name: t('settings.language.fr'), icon: '🇫🇷' },
  ];

  const handleLanguageSelect = async (code: string) => {
    try {
      // Change language immediately
      await i18n.changeLanguage(code);
      // Notify parent component
      onLanguageChange(code);
    } catch (error) {
      console.error('[LanguageSelector] Failed to change language:', error);
    }
  };

  const styles = StyleSheet.create({
    container: {
      paddingVertical: 8,
    },
    languageButton: {
      marginVertical: 4,
      justifyContent: 'flex-start',
      paddingHorizontal: 16,
    },
  });

  return (
    <View style={styles.container}>
      <List.Subheader>{t('settings.language.title')}</List.Subheader>
      {languages.map((language) => (
        <Button
          key={language.code}
          mode={selectedLanguage === language.code ? 'contained' : 'outlined'}
          onPress={() => handleLanguageSelect(language.code)}
          style={styles.languageButton}
          title={`${language.icon}  ${language.name}`}
          icon={selectedLanguage === language.code ? 'check' : undefined}
          iconPosition="right"
        />
      ))}
    </View>
  );
} 