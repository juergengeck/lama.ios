/**
 * settings.core - Platform-agnostic settings management
 */

// Export types
export type {
  Settings,
  AppSettings,
  DeviceSettings,
  NetworkSettings,
  AISettings,
  PrivacySettings,
  ChatSettings,
  SettingsKey,
  SettingsCategoryKey,
  SettingsPath,
  SettingsUpdate,
  SettingsStorage,
  SettingsEventType,
  SettingsEvent,
  SettingsEventListener,
} from './types/settings.js';

// Export plan
export { SettingsPlan } from './plans/SettingsPlan.js';
export type {
  GetSettingRequest,
  GetSettingResponse,
  SetSettingRequest,
  SetSettingResponse,
  GetCategoryRequest,
  GetCategoryResponse,
  SetCategoryRequest,
  SetCategoryResponse,
  GetAllSettingsRequest,
  GetAllSettingsResponse,
  SetAllSettingsRequest,
  SetAllSettingsResponse,
  ResetSettingsRequest,
  ResetSettingsResponse,
} from './plans/SettingsPlan.js';

// Export utilities
export {
  DEFAULT_SETTINGS,
  DEFAULT_APP_SETTINGS,
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_NETWORK_SETTINGS,
  DEFAULT_AI_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_CHAT_SETTINGS,
  mergeWithDefaults,
  validateSettings,
} from './utils/defaults.js';

export { createDefaultAppSettings } from './utils/createAppSettings.js';

// Export bootstrap settings types
export type { BootstrapSettings, BootstrapSettingsKey } from './types/bootstrap.js';
export { isBootstrapSettings } from './types/bootstrap.js';

// Export storage adapters
// Bootstrap (pre-init)
export { BootstrapSettingsStorage, DEFAULT_BOOTSTRAP_SETTINGS } from './storage/BootstrapSettingsStorage.js';
export type { SettingsStoreApi } from './storage/BootstrapSettingsStorage.js';

// Application (post-init)
export { OneCoreSettingsStorage } from './storage/OneCoreSettingsStorage.js';
export type { OneCoreSettingsDeps, FlatAppSettings } from './storage/OneCoreSettingsStorage.js';
