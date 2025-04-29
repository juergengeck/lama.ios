import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import * as SecureStore from 'expo-secure-store';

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
import journalDE from '../locales/de/journal.json';
import journalEN from '../locales/en/journal.json';
import journalFR from '../locales/fr/journal.json';
import messagesDE from '../locales/de/messages.json';
import messagesEN from '../locales/en/messages.json';
import messagesFR from '../locales/fr/messages.json';
import buttonsDE from '../locales/de/ui/buttons.json';
import buttonsEN from '../locales/en/ui/buttons.json';
import buttonsFR from '../locales/fr/ui/buttons.json';
import registrationDE from '../locales/de/auth/registration.json';
import registrationEN from '../locales/en/auth/registration.json';
import registrationFR from '../locales/fr/auth/registration.json';
import calendarDE from '../locales/de/calendar.json';
import calendarEN from '../locales/en/calendar.json';
import calendarFR from '../locales/fr/calendar.json';
import contactsDE from '../locales/de/contacts.json';
import contactsEN from '../locales/en/contacts.json';
import contactsFR from '../locales/fr/contacts.json';
import devicesEN from '../locales/en/devices.json';
import devicesDE from '../locales/de/devices.json';

const resources = {
  de: {
    navigation: navigationDE,
    settings: settingsDE,
    common: commonDE,
    journal: journalDE,
    messages: messagesDE,
    buttons: buttonsDE,
    registration: registrationDE,
    calendar: calendarDE,
    contacts: contactsDE,
    devices: devicesDE
  },
  en: {
    navigation: navigationEN,
    settings: settingsEN,
    common: commonEN,
    journal: journalEN,
    messages: messagesEN,
    buttons: buttonsEN,
    registration: registrationEN,
    calendar: calendarEN,
    contacts: contactsEN,
    devices: devicesEN
  },
  fr: {
    navigation: navigationFR,
    settings: settingsFR,
    common: commonFR,
    journal: journalFR,
    messages: messagesFR,
    buttons: buttonsFR,
    registration: registrationFR,
    calendar: calendarFR,
    contacts: contactsFR
  }
};

// Direct access to language setting via storage (available before propertyTree)
export async function getStoredLanguage(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync('app_language');
  } catch (error) {
    console.error('[i18n] Error getting stored language:', error);
    return null;
  }
}

export async function setStoredLanguage(language: string): Promise<void> {
  try {
    await SecureStore.setItemAsync('app_language', language);
    await i18n.changeLanguage(language);
  } catch (error) {
    console.error('[i18n] Error setting stored language:', error);
  }
}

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
    ns: ['navigation', 'settings', 'common', 'journal', 'messages', 'buttons', 'registration', 'calendar', 'contacts', 'devices'],
    interpolation: {
      escapeValue: false,
    },
    compatibilityJSON: 'v3',  // Force v3 compatibility mode
    returnNull: false,
    react: {
      useSuspense: false // This helps with modal rendering
    }
  });

export default i18n; 