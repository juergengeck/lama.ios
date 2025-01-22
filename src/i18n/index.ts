console.log('[i18n] Starting i18n initialization');

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import type { Locale } from 'date-fns';
import * as deLocale from 'date-fns/locale/de';
import * as enLocale from 'date-fns/locale/en-US';
import * as frLocale from 'date-fns/locale/fr';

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

// Import questionnaire translations
import deQuestionnaire from '@src/locales/digionko/de/digionko_questionnaires.json';
import enQuestionnaire from '@src/locales/digionko/en/digionko_questionnaires.json';
import frQuestionnaire from '@src/locales/digionko/fr/digionko_questionnaires.json';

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
    questionnaire: enQuestionnaire,
    digionko_tasks: enTasks,
    digionko_common: commonEN
  },
  de: {
    registration: deRegistration,
    settings: deSettings,
    navigation: deNavigation,
    questionnaire: deQuestionnaire,
    digionko_tasks: deTasks,
    digionko_common: commonDE
  },
  fr: {
    registration: frRegistration,
    settings: frSettings,
    navigation: frNavigation,
    questionnaire: frQuestionnaire,
    digionko_tasks: frTasks,
    digionko_common: commonFR
  },
};

// Get device locale
const deviceLanguage = Localization.locale.split('-')[0];
const supportedLanguages = ['de', 'en', 'fr'];
const defaultLanguage = 'de';

// Initialize i18next with react-i18next
i18n
  .use(initReactI18next)
  .init({
    compatibilityJSON: 'v3',
    resources,
    lng: deviceLanguage,
    fallbackLng: defaultLanguage,
    ns: ['questionnaire', 'registration', 'settings', 'navigation', 'digionko_tasks', 'digionko_common'],
    defaultNS: 'questionnaire',
    interpolation: {
      escapeValue: false,
    },
  }).then(() => {
    console.log('[i18n] Initialization complete');
  }).catch(error => {
    console.log('[i18n] Initialization failed:', error);
  });

/**
 * Wrapper for solving i18next issues
 *
 * This wrapper will always access the i18n instance currently used by the i18n-react library
 * We cannot export the i18n instance directly because it may change when using i18n provider.
 */
class I18nWrapper {
  get i18n() {
    return i18n;
  }

  t(key: string, options?: { ns?: string } & Record<string, any>): string {
    return this.i18n.t(key, options) as string;
  }

  async changeLanguage(lng: string): Promise<void> {
    await this.i18n.changeLanguage(lng);
  }

  getLocale(language?: string): Locale {
    const lang = language ? language : this.i18n.language;
    if (lang === 'en') {
      return enLocale as unknown as Locale;
    }
    if (lang === 'fr') {
      return frLocale as unknown as Locale;
    }
    return deLocale as unknown as Locale;
  }

  getLanguageNativeName(language?: string): string {
    const lang = language ? language : this.i18n.language;
    switch (lang) {
      case 'en':
        return 'Language: English';
      case 'fr':
        return 'Langue: Français';
      default:
        return 'Sprache: Deutsch';
    }
  }
}

export default new I18nWrapper(); 