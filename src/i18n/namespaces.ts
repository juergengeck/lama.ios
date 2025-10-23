/**
 * i18n namespace constants
 * Use these constants when accessing translations to avoid typos and maintain consistency
 */
export const Namespaces = {
  COMMON: 'common',
  NAVIGATION: 'navigation',
  JOURNAL: 'journal',
  MESSAGES: 'messages',
  CONTACTS: 'contacts',
  CHAT: 'chat',
  DEVICES: 'devices',
  HEALTH: 'health',
  TASKS: 'tasks',
  CALENDAR: 'calendar',
  MENU: 'menu',
  SETTINGS: {
    INDEX: 'settings:index',
    ACCOUNT: 'settings:account',
    APPEARANCE: 'settings:appearance',
    LANGUAGE: 'settings:language',
    DATA: 'settings:data',
    AI: 'settings:ai',
    DEVICES: 'settings:devices',
    CONTACTS: 'settings:contacts',
    INSTANCES: 'settings:instances'
  },
  UI: {
    BUTTONS: 'buttons'
  },
  AUTH: {
    REGISTRATION: 'registration'
  }
} as const;

// Type for namespace values
export type NamespaceKey = typeof Namespaces[keyof typeof Namespaces]; 