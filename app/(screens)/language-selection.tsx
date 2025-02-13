import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { List, HelperText, Divider, ActivityIndicator, Surface, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';

export default function LanguageSelectionScreen() {
  const router = useRouter();
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const { language, setLanguage } = useSettings();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const languages = [
    { code: 'en', name: t('language.en'), icon: '🇬🇧' },
    { code: 'de', name: t('language.de'), icon: '🇩🇪' },
    { code: 'fr', name: t('language.fr'), icon: '🇫🇷' }
  ];

  const handleLanguageSelect = async (code: string) => {
    if (isLoading || code === language) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await setLanguage(code);
      router.back();
    } catch (error) {
      console.error('Failed to change language:', error);
      setError(t('language.error'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Surface style={styles.container} elevation={0}>
      {languages.map((lang, index) => (
        <React.Fragment key={lang.code}>
          <List.Item
            title={`${lang.icon}  ${lang.name}`}
            titleStyle={{ color: theme.colors.onSurface }}
            onPress={() => handleLanguageSelect(lang.code)}
            disabled={isLoading || lang.code === language}
            right={(props) =>
              language === lang.code ? (
                <List.Icon {...props} icon="check" color={theme.colors.primary} />
              ) : isLoading && lang.code === language ? (
                <ActivityIndicator size={20} color={theme.colors.primary} />
              ) : null
            }
          />
          {index < languages.length - 1 && (
            <Divider style={[styles.divider, { backgroundColor: theme.colors.outlineVariant }]} />
          )}
        </React.Fragment>
      ))}
      {error && (
        <HelperText type="error" visible={true} style={styles.error}>
          {error}
        </HelperText>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    opacity: 0.12,
    marginHorizontal: 16
  },
  error: {
    marginHorizontal: 16,
    marginTop: 8
  }
}); 