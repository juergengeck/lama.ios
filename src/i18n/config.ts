import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

// Import translations
import navigationDE from './de/navigation.json';
import navigationEN from './en/navigation.json';
import navigationFR from './fr/navigation.json';
import settingsDE from './de/settings.json';
import settingsEN from './en/settings.json';
import settingsFR from './fr/settings.json';
import commonDE from './de/common.json';
import commonEN from './en/common.json';
import commonFR from './fr/common.json';
import buttonsDE from './de/ui/buttons.json';
import buttonsEN from './en/ui/buttons.json';
import buttonsFR from './fr/ui/buttons.json';
import llmEN from './en/llm.json';
import llmDE from './de/llm.json';
import llmFR from './fr/llm.json';
import contactsEN from './en/contacts.json';
import contactsDE from './de/contacts.json';
import contactsFR from './fr/contacts.json';
import messagesEN from './en/messages.json';
import messagesDE from './de/messages.json';
import messagesFR from './fr/messages.json';
import profileEN from './en/profile.json';
import profileDE from './de/profile.json';
import profileFR from './fr/profile.json';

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
  defaultNS: 'settings',
  fallbackNS: 'settings',
  ns: ['settings', 'llm', 'navigation', 'common', 'buttons', 'contacts', 'messages', 'profile'],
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