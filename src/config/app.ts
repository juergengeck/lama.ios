/**
 * Application Configuration
 */

// Early debug logging - this should show up even if logger isn't initialized
const earlyDebug = (msg: string) => {
  console.log(`[CONFIG_EARLY] ${msg}`);
  // @ts-ignore - __DEV__ is defined by React Native
  if (global.__DEV__) {
    console.warn(`[CONFIG_EARLY] ${msg}`); // Warnings show up more reliably in dev
  }
};

earlyDebug('Loading app configuration');

export const APP_CONFIG = {
  name: 'digionko',
  email: 'digionko@refinio.one',
  directory: 'digionko',
  secret: 'digionko-secret',  // Instance secret, not user auth
  ownerName: 'DigiOnko User',
} as const;

earlyDebug('APP_CONFIG loaded');

export const AUTH_CONFIG = {
  routes: {
    login: '/login',
    signup: '/signup',
    home: '/',
  },
  // Minimum requirements for secrets
  secretRequirements: {
    minLength: 8,
    requireNumbers: true,
    requireSpecialChars: true,
    requireUppercase: true,
    requireLowercase: true
  }
} as const;

earlyDebug('AUTH_CONFIG loaded');

// Server configuration
// @ts-ignore - __DEV__ is defined by React Native
export const COMM_SERVER_URL = global.__DEV__ 
  ? 'wss://comm10.dev.refinio.one/'
  : 'wss://comm.digionko.com/';

earlyDebug(`COMM_SERVER_URL set to: ${COMM_SERVER_URL}`);

// Export configuration object
export const CONFIG = {
  ...APP_CONFIG,
  COMM_SERVER_URL,
} as const;

earlyDebug('CONFIG object created');

export default {
  app: APP_CONFIG,
  auth: AUTH_CONFIG,
}; 