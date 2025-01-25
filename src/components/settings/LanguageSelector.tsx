import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text, List, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import i18n from '@src/i18n';

interface LanguageSelectorProps {
  selectedLanguage: string;
  onLanguageChange: (language: string) => void;
  showDescription?: boolean;
  i18nNamespace?: string;
}

export function LanguageSelector({ 
  selectedLanguage, 
  onLanguageChange,
  showDescription = true,
  i18nNamespace = 'settings'
}: LanguageSelectorProps) {
  const { t } = useTranslation(i18nNamespace);
  const theme = useTheme();

  const handleLanguageChange = async (language: string) => {
    await i18n.changeLanguage(language);
    onLanguageChange(language);
  };

  const styles = StyleSheet.create({
    container: {
      width: '100%',
    },
    languageButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 8,
    },
    languageButton: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.primary,
      minWidth: 48,
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
    },
    selectedLanguage: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    languageText: {
      color: theme.colors.primary,
      fontWeight: '600',
    },
    selectedLanguageText: {
      color: theme.colors.onPrimary,
      fontWeight: '600',
    },
  });

  return (
    <View style={styles.container}>
      <List.Item
        title={t('settings.language.title')}
        titleStyle={{ color: theme.colors.onSurface }}
        description={showDescription ? t(`settings.language.${selectedLanguage}`) : undefined}
        descriptionStyle={{ color: theme.colors.onSurfaceVariant }}
        left={props => <List.Icon {...props} icon="translate" color={theme.colors.onSurface} />}
      />
      <View style={styles.languageButtons}>
        <TouchableOpacity 
          style={[styles.languageButton, selectedLanguage === 'de' && styles.selectedLanguage]} 
          onPress={() => handleLanguageChange('de')}
        >
          <Text style={selectedLanguage === 'de' ? styles.selectedLanguageText : styles.languageText}>DE</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.languageButton, selectedLanguage === 'en' && styles.selectedLanguage]} 
          onPress={() => handleLanguageChange('en')}
        >
          <Text style={selectedLanguage === 'en' ? styles.selectedLanguageText : styles.languageText}>EN</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.languageButton, selectedLanguage === 'fr' && styles.selectedLanguage]} 
          onPress={() => handleLanguageChange('fr')}
        >
          <Text style={selectedLanguage === 'fr' ? styles.selectedLanguageText : styles.languageText}>FR</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
} 