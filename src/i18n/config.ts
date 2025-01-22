import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

// Import translations
import enNavigation from '@src/locales/en/navigation.json';
import enSettings from '@src/locales/en/settings.json';
import deNavigation from '@src/locales/de/navigation.json';
import deSettings from '@src/locales/de/settings.json';

// Import questionnaire translations
import enQuestionnaire from '@src/digionko/i18n/en.json';
import deQuestionnaire from '@src/digionko/i18n/de.json';
import frQuestionnaire from '@src/digionko/i18n/fr.json';

const resources = {
  en: {
    navigation: enNavigation,
    settings: enSettings,
    translation: enQuestionnaire,
  },
  de: {
    navigation: deNavigation,
    settings: deSettings,
    translation: deQuestionnaire,
  },
  fr: {
    translation: frQuestionnaire,
  },
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: Localization.locale.split('-')[0], // Use device language
    fallbackLng: 'en',
    defaultNS: 'translation',
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n; 