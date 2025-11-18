/**
 * Helper to create default AppSettings object
 * Used when initializing settings for the first time
 */

import type { FlatAppSettings } from '../storage/OneCoreSettingsStorage.js';
import { DEFAULT_SETTINGS } from './defaults.js';

/**
 * Create a default AppSettings object
 * @param ownerIdHash Instance owner ID hash
 * @returns Flattened AppSettings with defaults
 */
export function createDefaultAppSettings(ownerIdHash: string): FlatAppSettings {
    return {
        $type$: 'AppSettings',
        owner: ownerIdHash,
        // App Settings
        theme: DEFAULT_SETTINGS.app.theme,
        language: DEFAULT_SETTINGS.app.language,
        notifications: DEFAULT_SETTINGS.app.notifications,
        soundEnabled: DEFAULT_SETTINGS.app.soundEnabled,
        vibrationEnabled: DEFAULT_SETTINGS.app.vibrationEnabled,
        compactMode: DEFAULT_SETTINGS.app.compactMode,
        showTimestamps: DEFAULT_SETTINGS.app.showTimestamps,
        dateFormat: DEFAULT_SETTINGS.app.dateFormat,
        // Device Settings
        discoveryEnabled: DEFAULT_SETTINGS.device.discoveryEnabled,
        discoveryPort: DEFAULT_SETTINGS.device.discoveryPort,
        autoConnect: DEFAULT_SETTINGS.device.autoConnect,
        addOnlyConnectedDevices: DEFAULT_SETTINGS.device.addOnlyConnectedDevices,
        showOfflineDevices: DEFAULT_SETTINGS.device.showOfflineDevices,
        discoveryTimeout: DEFAULT_SETTINGS.device.discoveryTimeout,
        // Network Settings
        commServerUrl: DEFAULT_SETTINGS.network.commServerUrl,
        autoReconnect: DEFAULT_SETTINGS.network.autoReconnect,
        connectionTimeout: DEFAULT_SETTINGS.network.connectionTimeout,
        enableWebSocket: DEFAULT_SETTINGS.network.enableWebSocket,
        enableQUIC: DEFAULT_SETTINGS.network.enableQUIC,
        enableBluetooth: DEFAULT_SETTINGS.network.enableBluetooth,
        // AI Settings
        aiEnabled: DEFAULT_SETTINGS.ai.enabled,
        aiProvider: DEFAULT_SETTINGS.ai.provider,
        aiModel: DEFAULT_SETTINGS.ai.model,
        aiTemperature: DEFAULT_SETTINGS.ai.temperature,
        aiMaxTokens: DEFAULT_SETTINGS.ai.maxTokens,
        aiStreamResponses: DEFAULT_SETTINGS.ai.streamResponses,
        aiAutoSummarize: DEFAULT_SETTINGS.ai.autoSummarize,
        aiKeywordExtraction: DEFAULT_SETTINGS.ai.keywordExtraction,
        // Privacy Settings
        encryptStorage: DEFAULT_SETTINGS.privacy.encryptStorage,
        requirePINOnStartup: DEFAULT_SETTINGS.privacy.requirePINOnStartup,
        autoLockTimeout: DEFAULT_SETTINGS.privacy.autoLockTimeout,
        sendAnalytics: DEFAULT_SETTINGS.privacy.sendAnalytics,
        sendCrashReports: DEFAULT_SETTINGS.privacy.sendCrashReports,
        // Chat Settings
        enterToSend: DEFAULT_SETTINGS.chat.enterToSend,
        showReadReceipts: DEFAULT_SETTINGS.chat.showReadReceipts,
        groupMessagesBy: DEFAULT_SETTINGS.chat.groupMessagesBy,
        maxHistoryDays: DEFAULT_SETTINGS.chat.maxHistoryDays,
        autoDownloadMedia: DEFAULT_SETTINGS.chat.autoDownloadMedia,
        maxMediaSize: DEFAULT_SETTINGS.chat.maxMediaSize
    };
}
