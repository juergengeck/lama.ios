/**
 * i18n configuration and exports
 * 
 * This module provides:
 * - i18n instance configured for the app
 * - Namespace constants for type-safe translation keys
 * - Language utilities
 */

import i18n from './config';
export * from './namespaces';

// Language utilities
export const supportedLanguages = ['de', 'en', 'fr'] as const;
export type SupportedLanguage = (typeof supportedLanguages)[number];

export const defaultLanguage = 'de' as const;

export const getLanguageLabel = (lang: SupportedLanguage): string => {
  switch (lang) {
    case 'en':
      return 'English';
    case 'fr':
      return 'Français';
    default:
      return 'Deutsch';
  }
};

// Declare module augmentation for i18next
declare module 'i18next' {
  interface CustomTypeOptions {
    returnNull: false;
  }
}

export default i18n; 