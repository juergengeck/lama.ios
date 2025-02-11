import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

// Import translations
import navigationDE from '../locales/de/navigation.json';
import navigationEN from '../locales/en/navigation.json';
import navigationFR from '../locales/fr/navigation.json';
import settingsDE from '../locales/de/settings.json';
import settingsEN from '../locales/en/settings.json';
import settingsFR from '../locales/fr/settings.json';
import commonDE from '../locales/de/common.json';
import commonEN from '../locales/en/common.json';
import commonFR from '../locales/fr/common.json';
import buttonsDE from '../locales/de/ui/buttons.json';
import buttonsEN from '../locales/en/ui/buttons.json';
import buttonsFR from '../locales/fr/ui/buttons.json';
import llmEN from '../locales/en/llm.json';
import llmDE from '../locales/de/llm.json';
import llmFR from '../locales/fr/llm.json';

const resources = {
  de: {
    navigation: navigationDE,
    settings: settingsDE,
    common: commonDE,
    buttons: buttonsDE,
    llm: llmDE
  },
  en: {
    navigation: navigationEN,
    settings: settingsEN,
    common: commonEN,
    buttons: buttonsEN,
    llm: llmEN
  },
  fr: {
    navigation: navigationFR,
    settings: settingsFR,
    common: commonFR,
    buttons: buttonsFR,
    llm: llmFR
  }
};

// Get device locale
const deviceLanguage = Localization.locale.split('-')[0];
const supportedLanguages = ['de', 'en', 'fr'];
const defaultLanguage = 'de';

// Use device language if supported, otherwise fallback to German
const initialLanguage = supportedLanguages.includes(deviceLanguage) ? deviceLanguage : defaultLanguage;

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: initialLanguage,
    fallbackLng: defaultLanguage,
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
    compatibilityJSON: 'v3',
  });

export default i18n; 