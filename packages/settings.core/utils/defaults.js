/**
 * Default settings values
 */
/**
 * Default app settings
 */
export const DEFAULT_APP_SETTINGS = {
    theme: 'auto',
    language: 'en',
    notifications: true,
    soundEnabled: true,
    vibrationEnabled: true,
    compactMode: false,
    showTimestamps: true,
    dateFormat: '24h',
};
/**
 * Default device settings
 * IMPORTANT: Discovery disabled by default for privacy, security, and battery
 */
export const DEFAULT_DEVICE_SETTINGS = {
    discoveryEnabled: false, // Disabled by default
    discoveryPort: 49497,
    autoConnect: false,
    addOnlyConnectedDevices: true,
    showOfflineDevices: true,
    discoveryTimeout: 30000, // 30 seconds
};
/**
 * Default network settings
 */
export const DEFAULT_NETWORK_SETTINGS = {
    commServerUrl: 'wss://comm10.dev.refinio.one',
    autoReconnect: true,
    connectionTimeout: 30000, // 30 seconds
    enableWebSocket: true,
    enableQUIC: false, // Not stable yet
    enableBluetooth: false, // Mobile only
};
/**
 * Default AI settings
 */
export const DEFAULT_AI_SETTINGS = {
    enabled: false, // Disabled by default
    provider: 'ollama',
    model: 'llama2',
    temperature: 0.7,
    maxTokens: 2000,
    streamResponses: true,
    autoSummarize: false,
    keywordExtraction: true,
};
/**
 * Default privacy settings
 */
export const DEFAULT_PRIVACY_SETTINGS = {
    encryptStorage: false, // Expo SecureStore already encrypts
    requirePINOnStartup: false,
    autoLockTimeout: 0, // Never
    sendAnalytics: false,
    sendCrashReports: false,
};
/**
 * Default chat settings
 */
export const DEFAULT_CHAT_SETTINGS = {
    enterToSend: true,
    showReadReceipts: true,
    groupMessagesBy: 'hour',
    maxHistoryDays: 0, // Unlimited
    autoDownloadMedia: true,
    maxMediaSize: 10, // 10 MB
};
/**
 * Complete default settings
 */
export const DEFAULT_SETTINGS = {
    app: DEFAULT_APP_SETTINGS,
    device: DEFAULT_DEVICE_SETTINGS,
    network: DEFAULT_NETWORK_SETTINGS,
    ai: DEFAULT_AI_SETTINGS,
    privacy: DEFAULT_PRIVACY_SETTINGS,
    chat: DEFAULT_CHAT_SETTINGS,
};
/**
 * Merge user settings with defaults
 * Ensures all required fields are present
 */
export function mergeWithDefaults(userSettings) {
    return {
        app: { ...DEFAULT_APP_SETTINGS, ...userSettings.app },
        device: { ...DEFAULT_DEVICE_SETTINGS, ...userSettings.device },
        network: { ...DEFAULT_NETWORK_SETTINGS, ...userSettings.network },
        ai: { ...DEFAULT_AI_SETTINGS, ...userSettings.ai },
        privacy: { ...DEFAULT_PRIVACY_SETTINGS, ...userSettings.privacy },
        chat: { ...DEFAULT_CHAT_SETTINGS, ...userSettings.chat },
    };
}
/**
 * Validate settings values
 * Returns validation errors or null if valid
 */
export function validateSettings(settings) {
    const errors = [];
    // Validate app settings
    if (settings.app) {
        if (settings.app.theme && !['light', 'dark', 'auto'].includes(settings.app.theme)) {
            errors.push('Invalid theme value');
        }
        if (settings.app.language && !['en', 'de', 'es', 'fr'].includes(settings.app.language)) {
            errors.push('Invalid language value');
        }
        if (settings.app.dateFormat && !['12h', '24h'].includes(settings.app.dateFormat)) {
            errors.push('Invalid date format value');
        }
    }
    // Validate device settings
    if (settings.device) {
        if (settings.device.discoveryPort && (settings.device.discoveryPort < 1024 || settings.device.discoveryPort > 65535)) {
            errors.push('Discovery port must be between 1024 and 65535');
        }
        if (settings.device.discoveryTimeout && settings.device.discoveryTimeout < 1000) {
            errors.push('Discovery timeout must be at least 1000ms');
        }
    }
    // Validate network settings
    if (settings.network) {
        if (settings.network.commServerUrl && !settings.network.commServerUrl.match(/^wss?:\/\/.+/)) {
            errors.push('CommServer URL must start with ws:// or wss://');
        }
        if (settings.network.connectionTimeout && settings.network.connectionTimeout < 1000) {
            errors.push('Connection timeout must be at least 1000ms');
        }
    }
    // Validate AI settings
    if (settings.ai) {
        if (settings.ai.provider && !['ollama', 'lmstudio', 'claude', 'openai'].includes(settings.ai.provider)) {
            errors.push('Invalid AI provider');
        }
        if (settings.ai.temperature !== undefined && (settings.ai.temperature < 0 || settings.ai.temperature > 2)) {
            errors.push('Temperature must be between 0 and 2');
        }
        if (settings.ai.maxTokens !== undefined && settings.ai.maxTokens < 1) {
            errors.push('Max tokens must be at least 1');
        }
    }
    // Validate privacy settings
    if (settings.privacy) {
        if (settings.privacy.autoLockTimeout !== undefined && settings.privacy.autoLockTimeout < 0) {
            errors.push('Auto lock timeout must be 0 or greater');
        }
    }
    // Validate chat settings
    if (settings.chat) {
        if (settings.chat.groupMessagesBy && !['none', 'hour', 'day'].includes(settings.chat.groupMessagesBy)) {
            errors.push('Invalid group messages by value');
        }
        if (settings.chat.maxHistoryDays !== undefined && settings.chat.maxHistoryDays < 0) {
            errors.push('Max history days must be 0 or greater');
        }
        if (settings.chat.maxMediaSize !== undefined && settings.chat.maxMediaSize < 1) {
            errors.push('Max media size must be at least 1 MB');
        }
    }
    return errors.length > 0 ? errors : null;
}
//# sourceMappingURL=defaults.js.map