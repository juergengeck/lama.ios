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
    theme?: 'light' | 'dark' | 'auto';
    lastUser?: string;
    lastInstancePath?: string;
    instanceConfig?: {
        commServerUrl?: string;
        discoveryPort?: number;
        discoveryEnabled?: boolean;
    };
    credentials?: {
        [provider: string]: string;
    };
    platform?: {
        [key: string]: any;
    };
}
/**
 * Bootstrap settings keys
 */
export type BootstrapSettingsKey = keyof BootstrapSettings;
/**
 * Type guard for bootstrap settings
 */
export declare function isBootstrapSettings(obj: unknown): obj is BootstrapSettings;
//# sourceMappingURL=bootstrap.d.ts.map