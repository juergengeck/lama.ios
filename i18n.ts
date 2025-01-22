import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

// Import translations
import navigationDE from './src/locales/de/navigation.json';
import navigationEN from './src/locales/en/navigation.json';
import navigationFR from './src/locales/fr/navigation.json';
import settingsDE from './src/locales/de/settings.json';
import settingsEN from './src/locales/en/settings.json';
import settingsFR from './src/locales/fr/settings.json';
import commonDE from './src/locales/digionko/de/digionko_common.json';
import commonEN from './src/locales/digionko/en/digionko_common.json';
import commonFR from './src/locales/digionko/fr/digionko_common.json';

// Import digionko translations
import digionkoQuestionnairesDE from './src/locales/digionko/de/digionko_questionnaires.json';
import digionkoQuestionnairesEN from './src/locales/digionko/en/digionko_questionnaires.json';
import digionkoQuestionnairesFR from './src/locales/digionko/fr/digionko_questionnaires.json';
import digionkoRegistrationDE from './src/locales/digionko/de/digionko_registration.json';
import digionkoRegistrationEN from './src/locales/digionko/en/digionko_registration.json';
import digionkoRegistrationFR from './src/locales/digionko/fr/digionko_registration.json';
import digionkoInquiriesDE from './src/locales/digionko/de/digionko_inquiriesAndStudies.json';
import digionkoInquiriesEN from './src/locales/digionko/en/digionko_inquiriesAndStudies.json';
import digionkoInquiriesFR from './src/locales/digionko/fr/digionko_inquiriesAndStudies.json';

const resources = {
  de: {
    navigation: navigationDE,
    settings: settingsDE,
    questionnaire: digionkoQuestionnairesDE,
    registration: digionkoRegistrationDE,
    inquiries: digionkoInquiriesDE,
    common: commonDE
  },
  en: {
    navigation: navigationEN,
    settings: settingsEN,
    questionnaire: digionkoQuestionnairesEN,
    registration: digionkoRegistrationEN,
    inquiries: digionkoInquiriesEN,
    common: commonEN
  },
  fr: {
    navigation: navigationFR,
    settings: settingsFR,
    questionnaire: digionkoQuestionnairesFR,
    registration: digionkoRegistrationFR,
    inquiries: digionkoInquiriesFR,
    common: commonFR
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
    defaultNS: 'questionnaire',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
  });

export default i18n; 