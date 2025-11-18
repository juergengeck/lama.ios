/**
 * Default settings values
 */
import type { Settings } from '../types/settings.js';
/**
 * Default app settings
 */
export declare const DEFAULT_APP_SETTINGS: Settings['app'];
/**
 * Default device settings
 * IMPORTANT: Discovery disabled by default for privacy, security, and battery
 */
export declare const DEFAULT_DEVICE_SETTINGS: Settings['device'];
/**
 * Default network settings
 */
export declare const DEFAULT_NETWORK_SETTINGS: Settings['network'];
/**
 * Default AI settings
 */
export declare const DEFAULT_AI_SETTINGS: Settings['ai'];
/**
 * Default privacy settings
 */
export declare const DEFAULT_PRIVACY_SETTINGS: Settings['privacy'];
/**
 * Default chat settings
 */
export declare const DEFAULT_CHAT_SETTINGS: Settings['chat'];
/**
 * Complete default settings
 */
export declare const DEFAULT_SETTINGS: Settings;
/**
 * Merge user settings with defaults
 * Ensures all required fields are present
 */
export declare function mergeWithDefaults(userSettings: Partial<Settings>): Settings;
/**
 * Validate settings values
 * Returns validation errors or null if valid
 */
export declare function validateSettings(settings: Partial<Settings>): string[] | null;
//# sourceMappingURL=defaults.d.ts.map