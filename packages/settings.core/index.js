/**
 * settings.core - Platform-agnostic settings management
 */
// Export plan
export { SettingsPlan } from './plans/SettingsPlan.js';
// Export utilities
export { DEFAULT_SETTINGS, DEFAULT_APP_SETTINGS, DEFAULT_DEVICE_SETTINGS, DEFAULT_NETWORK_SETTINGS, DEFAULT_AI_SETTINGS, DEFAULT_PRIVACY_SETTINGS, DEFAULT_CHAT_SETTINGS, mergeWithDefaults, validateSettings, } from './utils/defaults.js';
export { createDefaultAppSettings } from './utils/createAppSettings.js';
export { isBootstrapSettings } from './types/bootstrap.js';
// Export storage adapters
// Bootstrap (pre-init)
export { BootstrapSettingsStorage, DEFAULT_BOOTSTRAP_SETTINGS } from './storage/BootstrapSettingsStorage.js';
// Application (post-init)
export { OneCoreSettingsStorage } from './storage/OneCoreSettingsStorage.js';
//# sourceMappingURL=index.js.map