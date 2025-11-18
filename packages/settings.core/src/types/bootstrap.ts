/**
 * Bootstrap settings types
 *
 * Settings needed BEFORE ONE instance initialization:
 * - Theme (before UI loads)
 * - Recent credentials
 * - Instance configuration
 * - Platform settings
 * - Sensitive data (outside ONE database)
 */

/**
 * Bootstrap settings interface
 * These settings are stored using ONE.core SettingsStore
 * (available before ONE instance init)
 */
export interface BootstrapSettings {
    // UI Settings (before load)
    theme?: 'light' | 'dark' | 'auto';

    // User/Instance Selection
    lastUser?: string;              // Recently used email/identifier
    lastInstancePath?: string;      // Last used instance storage path

    // Platform Configuration
    instanceConfig?: {
        commServerUrl?: string;     // CommServer URL
        discoveryPort?: number;     // Discovery port
        discoveryEnabled?: boolean; // Discovery on/off (before ONE init)
    };

    // Sensitive Data (outside ONE database)
    credentials?: {
        [provider: string]: string; // API keys, tokens
    };

    // Platform-Specific Settings
    platform?: {
        [key: string]: any;         // Platform-specific config
    };
}

/**
 * Bootstrap settings keys
 */
export type BootstrapSettingsKey = keyof BootstrapSettings;

/**
 * Type guard for bootstrap settings
 */
export function isBootstrapSettings(obj: unknown): obj is BootstrapSettings {
    if (!obj || typeof obj !== 'object') return false;

    const settings = obj as any;

    // Optional validation - all fields are optional
    if (settings.theme && !['light', 'dark', 'auto'].includes(settings.theme)) {
        return false;
    }

    return true;
}
