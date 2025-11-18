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
 * Type guard for bootstrap settings
 */
export function isBootstrapSettings(obj) {
    if (!obj || typeof obj !== 'object')
        return false;
    const settings = obj;
    // Optional validation - all fields are optional
    if (settings.theme && !['light', 'dark', 'auto'].includes(settings.theme)) {
        return false;
    }
    return true;
}
//# sourceMappingURL=bootstrap.js.map