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
import contactsEN from '../locales/en/contacts.json';
import contactsDE from '../locales/de/contacts.json';
import contactsFR from '../locales/fr/contacts.json';
import messagesEN from '../locales/en/messages.json';
import messagesDE from '../locales/de/messages.json';
import messagesFR from '../locales/fr/messages.json';
import profileEN from '../locales/en/profile.json';
import profileDE from '../locales/de/profile.json';
import profileFR from '../locales/fr/profile.json';

const resources = {
  de: {
    navigation: navigationDE,
    settings: settingsDE,
    common: commonDE,
    buttons: buttonsDE,
    llm: llmDE,
    contacts: contactsDE,
    messages: messagesDE,
    profile: profileDE
  },
  en: {
    navigation: navigationEN,
    settings: settingsEN,
    common: commonEN,
    buttons: buttonsEN,
    llm: llmEN,
    contacts: contactsEN,
    messages: messagesEN,
    profile: profileEN
  },
  fr: {
    navigation: navigationFR,
    settings: settingsFR,
    common: commonFR,
    buttons: buttonsFR,
    llm: llmFR,
    contacts: contactsFR,
    messages: messagesFR,
    profile: profileFR
  }
};

// Get device locale
const deviceLanguage = Localization.locale.split('-')[0];
const supportedLanguages = ['de', 'en', 'fr'];
const defaultLanguage = 'de';

// Use device language if supported, otherwise fallback to German
const initialLanguage = supportedLanguages.includes(deviceLanguage) ? deviceLanguage : defaultLanguage;

// Initialize i18next
const i18nInstance = i18n.use(initReactI18next);

// Initialize synchronously to ensure it's ready before export
i18nInstance.init({
  resources,
  lng: initialLanguage,
  fallbackLng: defaultLanguage,
  defaultNS: 'common',
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
  compatibilityJSON: 'v3',
  react: {
    useSuspense: false,
    bindI18n: 'languageChanged loaded',
    bindI18nStore: '',
    transEmptyNodeValue: '',
    transSupportBasicHtmlNodes: true,
    transKeepBasicHtmlNodesFor: ['br', 'strong', 'i', 'p']
  },
  debug: false,
  saveMissing: false,
  updateMissing: false,
  detection: {
    order: ['querystring', 'navigator'],
    caches: []
  }
});

export default i18nInstance; 