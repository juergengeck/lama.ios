/**
 * SettingsPlan - Platform-agnostic settings management
 *
 * This plan provides a unified API for settings across all platforms.
 * It uses dependency injection for storage, allowing each platform to
 * provide its own storage implementation.
 */
import type { Settings, SettingsKey, SettingsCategoryKey, SettingsStorage, SettingsEventListener } from '../types/settings.js';
/**
 * SettingsPlan request/response types
 */
export interface GetSettingRequest<K extends SettingsKey = SettingsKey> {
    category: K;
    key: SettingsCategoryKey<K>;
}
export interface GetSettingResponse<K extends SettingsKey = SettingsKey> {
    value: Settings[K][SettingsCategoryKey<K>];
}
export interface SetSettingRequest<K extends SettingsKey = SettingsKey> {
    category: K;
    key: SettingsCategoryKey<K>;
    value: Settings[K][SettingsCategoryKey<K>];
}
export interface SetSettingResponse {
    success: boolean;
    error?: string;
}
export interface GetCategoryRequest<K extends SettingsKey = SettingsKey> {
    category: K;
}
export interface GetCategoryResponse<K extends SettingsKey = SettingsKey> {
    settings: Settings[K];
}
export interface SetCategoryRequest<K extends SettingsKey = SettingsKey> {
    category: K;
    settings: Settings[K];
}
export interface SetCategoryResponse {
    success: boolean;
    error?: string;
}
export interface GetAllSettingsRequest {
}
export interface GetAllSettingsResponse {
    settings: Settings;
}
export interface SetAllSettingsRequest {
    settings: Settings;
}
export interface SetAllSettingsResponse {
    success: boolean;
    error?: string;
}
export interface ResetSettingsRequest {
    category?: SettingsKey;
}
export interface ResetSettingsResponse {
    success: boolean;
}
/**
 * SettingsPlan implementation
 */
export declare class SettingsPlan {
    private storage;
    private cache;
    private eventListeners;
    /**
     * Create a new SettingsPlan
     * @param storage Platform-specific storage implementation
     */
    constructor(storage: SettingsStorage);
    /**
     * Initialize settings (load from storage)
     */
    init(): Promise<void>;
    /**
     * Get a single setting value
     */
    getSetting<K extends SettingsKey>(request: GetSettingRequest<K>): Promise<GetSettingResponse<K>>;
    /**
     * Set a single setting value
     */
    setSetting<K extends SettingsKey>(request: SetSettingRequest<K>): Promise<SetSettingResponse>;
    /**
     * Get all settings for a category
     */
    getCategory<K extends SettingsKey>(request: GetCategoryRequest<K>): Promise<GetCategoryResponse<K>>;
    /**
     * Set all settings for a category
     */
    setCategory<K extends SettingsKey>(request: SetCategoryRequest<K>): Promise<SetCategoryResponse>;
    /**
     * Get all settings
     */
    getAllSettings(request: GetAllSettingsRequest): Promise<GetAllSettingsResponse>;
    /**
     * Set all settings
     */
    setAllSettings(request: SetAllSettingsRequest): Promise<SetAllSettingsResponse>;
    /**
     * Reset settings to defaults
     */
    resetSettings(request: ResetSettingsRequest): Promise<ResetSettingsResponse>;
    /**
     * Subscribe to settings events
     */
    addEventListener(listener: SettingsEventListener): () => void;
    /**
     * Emit a settings event to all listeners
     */
    private emitEvent;
}
//# sourceMappingURL=SettingsPlan.d.ts.map