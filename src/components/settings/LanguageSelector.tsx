import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { List, ActivityIndicator, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';

export interface LanguageSelectorProps {
  selectedLanguage: string;
  onLanguageChange: (lang: string) => Promise<void>;
  isLoading: boolean;
  isDark: boolean;
}

/**
 * Language Selector Component
 * 
 * Allows users to switch between supported languages.
 * Displays loading state during language changes and error messages if they occur.
 * 
 * @component
 */
export function LanguageSelector({ selectedLanguage, onLanguageChange, isLoading, isDark }: LanguageSelectorProps) {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const { styles: appStyles } = useAppTheme();

  const styles = StyleSheet.create({
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.outline,
      opacity: 0.12,
      marginHorizontal: 16
    }
  });

  const languages = useMemo(() => [
    { code: 'en', name: t('language.en'), icon: '🇬🇧' },
    { code: 'de', name: t('language.de'), icon: '🇩🇪' },
    { code: 'fr', name: t('language.fr'), icon: '🇫🇷' }
  ], [t]);

  const selectedLang = languages.find(l => l.code === selectedLanguage);

  return (
    <>
      <List.Item
        title={t('language.current')}
        description={selectedLang ? selectedLang.name : t('language.en')}
        style={appStyles.settingsItem}
        right={props => 
          isLoading ? (
            <ActivityIndicator 
              size={20} 
              color={theme.colors.primary}
              style={{ marginRight: 8 }}
            />
          ) : null
        }
      />
      {languages.map((language, index) => (
        <React.Fragment key={language.code}>
          <List.Item
            title={`${language.icon}  ${language.name}`}
            onPress={() => !isLoading && onLanguageChange(language.code)}
            disabled={isLoading || language.code === selectedLanguage}
            style={[
              appStyles.settingsItem,
              index === languages.length - 1 && appStyles.settingsItemLast
            ]}
            right={props => 
              selectedLanguage === language.code ? (
                <List.Icon {...props} icon="check" />
              ) : null
            }
          />
          {index < languages.length - 1 && <View style={styles.divider} />}
        </React.Fragment>
      ))}
    </>
  );
} 