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
import enRegistration from '@src/locales/en/registration.json';
import deRegistration from '@src/locales/de/registration.json';
import frRegistration from '@src/locales/fr/registration.json';

console.log('[i18n] Registration translations loaded');

// Import settings translations
import enSettings from '@src/locales/en/settings.json';
import deSettings from '@src/locales/de/settings.json';
import frSettings from '@src/locales/fr/settings.json';

// Import task translations
import enTasks from '@src/locales/en/tasks.json';
import deTasks from '@src/locales/de/tasks.json';
import frTasks from '@src/locales/fr/tasks.json';

// Import common translations
import commonDE from '@src/locales/de/common.json';
import commonEN from '@src/locales/en/common.json';
import commonFR from '@src/locales/fr/common.json';

// Import button translations
import buttonsDE from '@src/locales/de/buttons.json';
import buttonsEN from '@src/locales/en/buttons.json';
import buttonsFR from '@src/locales/fr/buttons.json';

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
    tasks: enTasks,
    common: commonEN,
    buttons: buttonsEN
  },
  de: {
    registration: deRegistration,
    settings: deSettings,
    tasks: deTasks,
    common: commonDE,
    buttons: buttonsDE
  },
  fr: {
    registration: frRegistration,
    settings: frSettings,
    tasks: frTasks,
    common: commonFR,
    buttons: buttonsFR
  }
};

// Initialize i18next
i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: Localization.locale.split('-')[0], // Use device language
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