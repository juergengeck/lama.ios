/**
 * Enhanced i18n configuration
 * 
 * This is a standalone module that enhances the root i18n instance
 * with additional resources.
 */

// Import i18n directly from i18next first, to access its methods
import i18next from 'i18next';
// Then import the initialized instance (should match the root i18n)
import i18n from '../../i18n';
import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';

// Import translations
import navigationDE from '../locales/de/navigation.json';
import navigationEN from '../locales/en/navigation.json';
import navigationFR from '../locales/fr/navigation.json';
import navigationPL from '../locales/pl/navigation.json';
import navigationUK from '../locales/uk/navigation.json';
import commonDE from '../locales/de/common.json';
import commonEN from '../locales/en/common.json';
import commonFR from '../locales/fr/common.json';
import commonPL from '../locales/pl/common.json';
import commonUK from '../locales/uk/common.json';
import journalDE from '../locales/de/journal.json';
import journalEN from '../locales/en/journal.json';
import journalFR from '../locales/fr/journal.json';
import journalPL from '../locales/pl/journal.json';
import journalUK from '../locales/uk/journal.json';
import messagesDE from '../locales/de/messages.json';
import messagesEN from '../locales/en/messages.json';
import messagesFR from '../locales/fr/messages.json';
import messagesPL from '../locales/pl/messages.json';
import messagesUK from '../locales/uk/messages.json';
import buttonsDE from '../locales/de/ui/buttons.json';
import buttonsEN from '../locales/en/ui/buttons.json';
import buttonsFR from '../locales/fr/ui/buttons.json';
import buttonsPL from '../locales/pl/ui/buttons.json';
import buttonsUK from '../locales/uk/ui/buttons.json';
import registrationDE from '../locales/de/auth/registration.json';
import registrationEN from '../locales/en/auth/registration.json';
import registrationFR from '../locales/fr/auth/registration.json';
import registrationPL from '../locales/pl/auth/registration.json';
import registrationUK from '../locales/uk/auth/registration.json';
import calendarDE from '../locales/de/calendar.json';
import calendarEN from '../locales/en/calendar.json';
import calendarFR from '../locales/fr/calendar.json';
import calendarPL from '../locales/pl/calendar.json';
import calendarUK from '../locales/uk/calendar.json';
import contactsDE from '../locales/de/contacts.json';
import contactsEN from '../locales/en/contacts.json';
import contactsFR from '../locales/fr/contacts.json';
import contactsPL from '../locales/pl/contacts.json';
import contactsUK from '../locales/uk/contacts.json';
import devicesEN from '../locales/en/devices.json';
import devicesDE from '../locales/de/devices.json';
import devicesFR from '../locales/fr/devices.json';
import devicesPL from '../locales/pl/devices.json';
import devicesUK from '../locales/uk/devices.json';
import chatDE from '../locales/de/chat.json';
import chatEN from '../locales/en/chat.json';
import chatFR from '../locales/fr/chat.json';
import chatPL from '../locales/pl/chat.json';
import chatUK from '../locales/uk/chat.json';
import healthDE from '../locales/de/health.json';
import healthEN from '../locales/en/health.json';
import healthFR from '../locales/fr/health.json';
import healthPL from '../locales/pl/health.json';
import healthUK from '../locales/uk/health.json';
import tasksDE from '../locales/de/tasks.json';
import tasksEN from '../locales/en/tasks.json';
import tasksFR from '../locales/fr/tasks.json';
import tasksPL from '../locales/pl/tasks.json';
import tasksUK from '../locales/uk/tasks.json';
import menuDE from '../locales/de/menu.json';
import menuEN from '../locales/en/menu.json';
import menuFR from '../locales/fr/menu.json';
import menuPL from '../locales/pl/menu.json';
import menuUK from '../locales/uk/menu.json';

// Import refactored settings namespaces
import settingsIndexDE from '../locales/de/settings/index.json';
import settingsIndexEN from '../locales/en/settings/index.json';
import settingsIndexFR from '../locales/fr/settings/index.json';
import settingsIndexPL from '../locales/pl/settings/index.json';
import settingsIndexUK from '../locales/uk/settings/index.json';
import settingsAccountDE from '../locales/de/settings/account.json';
import settingsAccountEN from '../locales/en/settings/account.json';
import settingsAccountFR from '../locales/fr/settings/account.json';
import settingsAccountPL from '../locales/pl/settings/account.json';
import settingsAccountUK from '../locales/uk/settings/account.json';
import settingsAppearanceDE from '../locales/de/settings/appearance.json';
import settingsAppearanceEN from '../locales/en/settings/appearance.json';
import settingsAppearanceFR from '../locales/fr/settings/appearance.json';
import settingsAppearancePL from '../locales/pl/settings/appearance.json';
import settingsAppearanceUK from '../locales/uk/settings/appearance.json';
import settingsLanguageDE from '../locales/de/settings/language.json';
import settingsLanguageEN from '../locales/en/settings/language.json';
import settingsLanguageFR from '../locales/fr/settings/language.json';
import settingsLanguagePL from '../locales/pl/settings/language.json';
import settingsLanguageUK from '../locales/uk/settings/language.json';
import settingsDataDE from '../locales/de/settings/data.json';
import settingsDataEN from '../locales/en/settings/data.json';
import settingsDataFR from '../locales/fr/settings/data.json';
import settingsDataPL from '../locales/pl/settings/data.json';
import settingsDataUK from '../locales/uk/settings/data.json';
import settingsAiDE from '../locales/de/settings/ai.json';
import settingsAiEN from '../locales/en/settings/ai.json';
import settingsAiFR from '../locales/fr/settings/ai.json';
import settingsAiPL from '../locales/pl/settings/ai.json';
import settingsAiUK from '../locales/uk/settings/ai.json';
import settingsDevicesDE from '../locales/de/settings/devices.json';
import settingsDevicesEN from '../locales/en/settings/devices.json';
import settingsDevicesFR from '../locales/fr/settings/devices.json';
import settingsDevicesPL from '../locales/pl/settings/devices.json';
import settingsDevicesUK from '../locales/uk/settings/devices.json';
import settingsContactsDE from '../locales/de/settings/contacts.json';
import settingsContactsEN from '../locales/en/settings/contacts.json';
import settingsContactsFR from '../locales/fr/settings/contacts.json';
import settingsContactsPL from '../locales/pl/settings/contacts.json';
import settingsContactsUK from '../locales/uk/settings/contacts.json';
import settingsInstancesDE from '../locales/de/settings/instances.json';
import settingsInstancesEN from '../locales/en/settings/instances.json';
import settingsInstancesFR from '../locales/fr/settings/instances.json';
import settingsInstancesPL from '../locales/pl/settings/instances.json';
import settingsInstancesUK from '../locales/uk/settings/instances.json';
import settingsAboutEN from '../locales/en/settings/about.json';
import settingsConsentEN from '../locales/en/settings/consent.json';

// All resources we want to add to i18n
const resources = {
  de: {
    navigation: navigationDE,
    common: commonDE,
    journal: journalDE,
    messages: messagesDE,
    buttons: buttonsDE,
    registration: registrationDE,
    calendar: calendarDE,
    contacts: contactsDE,
    devices: devicesDE,
    chat: chatDE,
    health: healthDE,
    tasks: tasksDE,
    menu: menuDE,
    'settings:index': settingsIndexDE,
    'settings:account': settingsAccountDE,
    'settings:appearance': settingsAppearanceDE,
    'settings:language': settingsLanguageDE,
    'settings:data': settingsDataDE,
    'settings:ai': settingsAiDE,
    'settings:devices': settingsDevicesDE,
    'settings:contacts': settingsContactsDE,
    'settings:instances': settingsInstancesDE
  },
  en: {
    navigation: navigationEN,
    common: commonEN,
    journal: journalEN,
    messages: messagesEN,
    buttons: buttonsEN,
    registration: registrationEN,
    calendar: calendarEN,
    contacts: contactsEN,
    devices: devicesEN,
    chat: chatEN,
    health: healthEN,
    tasks: tasksEN,
    menu: menuEN,
    'settings:index': settingsIndexEN,
    'settings:account': settingsAccountEN,
    'settings:appearance': settingsAppearanceEN,
    'settings:language': settingsLanguageEN,
    'settings:data': settingsDataEN,
    'settings:ai': settingsAiEN,
    'settings:devices': settingsDevicesEN,
    'settings:contacts': settingsContactsEN,
    'settings:instances': settingsInstancesEN,
    'settings:about': settingsAboutEN,
    'settings:consent': settingsConsentEN
  },
  fr: {
    navigation: navigationFR,
    common: commonFR,
    journal: journalFR,
    messages: messagesFR,
    buttons: buttonsFR,
    registration: registrationFR,
    calendar: calendarFR,
    contacts: contactsFR,
    devices: devicesFR,
    chat: chatFR,
    health: healthFR,
    tasks: tasksFR,
    menu: menuFR,
    'settings:index': settingsIndexFR,
    'settings:account': settingsAccountFR,
    'settings:appearance': settingsAppearanceFR,
    'settings:language': settingsLanguageFR,
    'settings:data': settingsDataFR,
    'settings:ai': settingsAiFR,
    'settings:devices': settingsDevicesFR,
    'settings:contacts': settingsContactsFR,
    'settings:instances': settingsInstancesFR
  },
  pl: {
    navigation: navigationPL,
    common: commonPL,
    journal: journalPL,
    messages: messagesPL,
    buttons: buttonsPL,
    registration: registrationPL,
    calendar: calendarPL,
    contacts: contactsPL,
    devices: devicesPL,
    chat: chatPL,
    health: healthPL,
    tasks: tasksPL,
    menu: menuPL,
    'settings:index': settingsIndexPL,
    'settings:account': settingsAccountPL,
    'settings:appearance': settingsAppearancePL,
    'settings:language': settingsLanguagePL,
    'settings:data': settingsDataPL,
    'settings:ai': settingsAiPL,
    'settings:devices': settingsDevicesPL,
    'settings:contacts': settingsContactsPL,
    'settings:instances': settingsInstancesPL
  },
  uk: {
    navigation: navigationUK,
    common: commonUK,
    journal: journalUK,
    messages: messagesUK,
    buttons: buttonsUK,
    registration: registrationUK,
    calendar: calendarUK,
    contacts: contactsUK,
    devices: devicesUK,
    chat: chatUK,
    health: healthUK,
    tasks: tasksUK,
    menu: menuUK,
    'settings:index': settingsIndexUK,
    'settings:account': settingsAccountUK,
    'settings:appearance': settingsAppearanceUK,
    'settings:language': settingsLanguageUK,
    'settings:data': settingsDataUK,
    'settings:ai': settingsAiUK,
    'settings:devices': settingsDevicesUK,
    'settings:contacts': settingsContactsUK,
    'settings:instances': settingsInstancesUK
  }
};

// Function to load stored language (can be used after initialization)
export async function getStoredLanguage(): Promise<string | null> {
  try {
    return await SettingsStore.getItem('app_language') as string | null;
  } catch (error) {
    console.error('[i18n] Error getting stored language:', error);
    return null;
  }
}

// Function to save language preference
export async function setStoredLanguage(language: string): Promise<void> {
  try {
    await SettingsStore.setItem('app_language', language);
    
    // Ensure i18n instance is available before calling changeLanguage
    const i18nInstance = i18n || i18next;
    if (i18nInstance && typeof i18nInstance.changeLanguage === 'function') {
      await i18nInstance.changeLanguage(language);
    } else {
      console.warn('[i18n] i18n instance not ready, language will be applied on next initialization');
    }
  } catch (error) {
    console.error('[i18n] Error setting stored language:', error);
  }
}

// Add resources to the i18n instance in a safe way
try {
  // Use the default export from i18next as a fallback if the instance is not working
  const i18nInstance = typeof i18n.addResourceBundle === 'function' ? i18n : i18next;
  
  // Add resources for each language and namespace
  Object.keys(resources).forEach(lang => {
    Object.keys(resources[lang]).forEach(ns => {
      if (typeof i18nInstance.addResourceBundle === 'function') {
        i18nInstance.addResourceBundle(lang, ns, resources[lang][ns], true, true);
      } else {
        console.warn(`[i18n] Unable to add resource bundle for ${lang}/${ns} - addResourceBundle not found`);
      }
    });
  });
  
  console.log('[i18n] Enhanced configuration applied successfully');
} catch (error) {
  console.error('[i18n] Error applying enhanced configuration:', error);
}

// Export the i18n instance from the root
export default i18n; 