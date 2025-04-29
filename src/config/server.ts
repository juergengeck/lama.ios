/**
 * Server Configuration
 * 
 * Configuration settings for connecting to leute.one and other services
 */

// Server URLs for different environments
export const SERVERS = {
  DEVELOPMENT: {
    COMM_SERVER: 'ws://localhost:8080',
    GLUE_CHANNEL: 'ws://localhost:8080/glue',
    API_SERVER: 'http://localhost:8081',
  },
  PRODUCTION: {
    COMM_SERVER: 'wss://comm10.dev.refinio.one',
    GLUE_CHANNEL: 'wss://comm10.dev.refinio.one/glue',
    API_SERVER: 'https://api.refinio.one',
  },
  STAGING: {
    COMM_SERVER: 'wss://staging.refinio.one',
    GLUE_CHANNEL: 'wss://staging.refinio.one/glue',
    API_SERVER: 'https://staging-api.refinio.one',
  }
};

// Get the current environment
const isProduction = process.env.NODE_ENV === 'production';
const isStaging = process.env.REACT_APP_ENV === 'staging';

// Default server URLs based on environment
export const COMMSERVER_URL = isProduction
  ? (isStaging ? SERVERS.STAGING.COMM_SERVER : SERVERS.PRODUCTION.COMM_SERVER)
  : SERVERS.DEVELOPMENT.COMM_SERVER;

export const GLUE_CHANNEL = isProduction
  ? (isStaging ? SERVERS.STAGING.GLUE_CHANNEL : SERVERS.PRODUCTION.GLUE_CHANNEL)
  : SERVERS.DEVELOPMENT.GLUE_CHANNEL;

export const API_SERVER = isProduction
  ? (isStaging ? SERVERS.STAGING.API_SERVER : SERVERS.PRODUCTION.API_SERVER)
  : SERVERS.DEVELOPMENT.API_SERVER;

/**
 * Get all server URLs for the current environment
 */
export function getServerUrls() {
  if (isProduction) {
    return isStaging ? SERVERS.STAGING : SERVERS.PRODUCTION;
  }
  return SERVERS.DEVELOPMENT;
}

/**
 * Check if a URL is for the development environment
 */
export function isDevelopmentUrl(url: string): boolean {
  return url.includes('localhost') || url.includes('127.0.0.1');
}

/**
 * Check if a URL is for the staging environment
 */
export function isStagingUrl(url: string): boolean {
  return url.includes('staging');
}

/**
 * Validate that a comm server URL is properly formatted
 */
export function isValidCommServerUrl(url: string): boolean {
  return url.startsWith('ws://') || url.startsWith('wss://');
} 