/**
 * Settings types for LAMA
 * Platform-agnostic type definitions
 */
/**
 * App-level settings
 */
export interface AppSettings {
    theme: 'light' | 'dark' | 'auto';
    language: 'en' | 'de' | 'es' | 'fr';
    notifications: boolean;
    soundEnabled: boolean;
    vibrationEnabled: boolean;
    compactMode: boolean;
    showTimestamps: boolean;
    dateFormat: '12h' | '24h';
}
/**
 * Device/Network discovery settings
 */
export interface DeviceSettings {
    discoveryEnabled: boolean;
    discoveryPort: number;
    autoConnect: boolean;
    addOnlyConnectedDevices: boolean;
    showOfflineDevices: boolean;
    discoveryTimeout: number;
}
/**
 * Network/Connection settings
 */
export interface NetworkSettings {
    commServerUrl: string;
    autoReconnect: boolean;
    connectionTimeout: number;
    enableWebSocket: boolean;
    enableQUIC: boolean;
    enableBluetooth: boolean;
}
/**
 * AI/LLM settings
 */
export interface AISettings {
    enabled: boolean;
    provider: 'ollama' | 'lmstudio' | 'claude' | 'openai';
    model: string;
    temperature: number;
    maxTokens: number;
    streamResponses: boolean;
    autoSummarize: boolean;
    keywordExtraction: boolean;
}
/**
 * Privacy/Security settings
 */
export interface PrivacySettings {
    encryptStorage: boolean;
    requirePINOnStartup: boolean;
    autoLockTimeout: number;
    sendAnalytics: boolean;
    sendCrashReports: boolean;
}
/**
 * Chat/Messaging settings
 */
export interface ChatSettings {
    enterToSend: boolean;
    showReadReceipts: boolean;
    groupMessagesBy: 'none' | 'hour' | 'day';
    maxHistoryDays: number;
    autoDownloadMedia: boolean;
    maxMediaSize: number;
}
/**
 * Complete settings object
 */
export interface Settings {
    app: AppSettings;
    device: DeviceSettings;
    network: NetworkSettings;
    ai: AISettings;
    privacy: PrivacySettings;
    chat: ChatSettings;
}
/**
 * Settings keys (for type-safe access)
 */
export type SettingsKey = keyof Settings;
/**
 * Settings category keys
 */
export type SettingsCategoryKey<T extends SettingsKey> = keyof Settings[T];
/**
 * Settings path (e.g., 'app.theme', 'device.discoveryEnabled')
 */
export type SettingsPath = {
    [K in SettingsKey]: `${K}.${string & SettingsCategoryKey<K>}`;
}[SettingsKey];
/**
 * Settings update payload
 */
export interface SettingsUpdate<K extends SettingsKey = SettingsKey> {
    category: K;
    key: SettingsCategoryKey<K>;
    value: Settings[K][SettingsCategoryKey<K>];
}
/**
 * Platform storage interface
 * Each platform implements this to provide storage
 */
export interface SettingsStorage {
    /**
     * Get a setting value
     */
    get<K extends SettingsKey>(category: K, key: SettingsCategoryKey<K>): Promise<Settings[K][SettingsCategoryKey<K>] | null>;
    /**
     * Set a setting value
     */
    set<K extends SettingsKey>(category: K, key: SettingsCategoryKey<K>, value: Settings[K][SettingsCategoryKey<K>]): Promise<void>;
    /**
     * Get all settings for a category
     */
    getCategory<K extends SettingsKey>(category: K): Promise<Settings[K] | null>;
    /**
     * Set all settings for a category
     */
    setCategory<K extends SettingsKey>(category: K, settings: Settings[K]): Promise<void>;
    /**
     * Get all settings
     */
    getAll(): Promise<Settings | null>;
    /**
     * Set all settings
     */
    setAll(settings: Settings): Promise<void>;
    /**
     * Clear all settings
     */
    clear(): Promise<void>;
}
/**
 * Settings event types
 */
export type SettingsEventType = 'changed' | 'reset' | 'loaded';
/**
 * Settings event payload
 */
export interface SettingsEvent<K extends SettingsKey = SettingsKey> {
    type: SettingsEventType;
    category?: K;
    key?: SettingsCategoryKey<K>;
    value?: any;
    oldValue?: any;
}
/**
 * Settings event listener
 */
export type SettingsEventListener = (event: SettingsEvent) => void;
//# sourceMappingURL=settings.d.ts.map