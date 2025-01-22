console.log('[i18n] Starting i18n initialization');

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import type { Locale } from 'date-fns';
import de from 'date-fns/locale/de';
import enUS from 'date-fns/locale/en-US';
import fr from 'date-fns/locale/fr';

console.log('[i18n] Imports loaded');

// Import translations
import enRegistration from '@src/locales/digionko/en/digionko_registration.json';
import deRegistration from '@src/locales/digionko/de/digionko_registration.json';
import frRegistration from '@src/locales/digionko/fr/digionko_registration.json';

console.log('[i18n] Registration translations loaded');

import enSettings from '@src/locales/digionko/en/digionko_statistic.json';
import deSettings from '@src/locales/digionko/de/digionko_statistic.json';
import frSettings from '@src/locales/digionko/fr/digionko_statistic.json';

import enNavigation from '@src/locales/digionko/en/digionko_menu.json';
import deNavigation from '@src/locales/digionko/de/digionko_menu.json';
import frNavigation from '@src/locales/digionko/fr/digionko_menu.json';

// Import tasks translations
import enTasks from '@src/locales/digionko/en/digionko_tasks.json';
import deTasks from '@src/locales/digionko/de/digionko_tasks.json';
import frTasks from '@src/locales/digionko/fr/digionko_tasks.json';

// Import common translations
import commonDE from '@src/locales/digionko/de/common.json';
import commonEN from '@src/locales/digionko/en/common.json';
import commonFR from '@src/locales/digionko/fr/common.json';

// Declare module augmentation for i18next
declare module 'i18next' {
  interface CustomTypeOptions {
    returnNull: false;
  }
}

const resources = {
  en: {
    registration: enRegistration,
    settings: enSettings,
    navigation: enNavigation,
    tasks: enTasks,
    common: commonEN,
  },
  de: {
    registration: deRegistration,
    settings: deSettings,
    navigation: deNavigation,
    tasks: deTasks,
    common: commonDE,
  },
  fr: {
    registration: frRegistration,
    settings: frSettings,
    navigation: frNavigation,
    tasks: frTasks,
    common: commonFR,
  },
};

// Initialize i18next
i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: Localization.locale,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
  });

console.log('[i18n] Initialized with locale:', Localization.locale);

// Export wrapper class for i18n
class I18nWrapper {
  get i18n() {
    return i18n;
  }

  t(key: string, options?: { ns?: string } & Record<string, any>): string {
    return i18n.t(key, options);
  }

  async changeLanguage(lng: string): Promise<void> {
    await i18n.changeLanguage(lng);
  }

  getLocale(language?: string): Locale {
    const lang = language || i18n.language;
    switch (lang) {
      case 'de':
        return de as unknown as Locale;
      case 'fr':
        return fr as unknown as Locale;
      default:
        return enUS as unknown as Locale;
    }
  }

  getLanguageNativeName(language?: string): string {
    const lang = language || i18n.language;
    switch (lang) {
      case 'de':
        return 'Deutsch';
      case 'fr':
        return 'Français';
      default:
        return 'English';
    }
  }
}

export default new I18nWrapper(); 