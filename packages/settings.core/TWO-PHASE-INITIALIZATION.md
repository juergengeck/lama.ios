# Two-Phase Settings Initialization

**Date**: 2025-11-15

## Overview

LAMA settings use a two-phase initialization approach to handle both bootstrap settings (pre-ONE init) and application settings (post-ONE init).

---

## The Problem

Some settings are needed **before** ONE instance can be initialized:

❌ **Cannot use versioned objects for:**
- Theme/appearance (before UI loads)
- Recent user credentials
- Instance selection/configuration
- Platform settings required for ONE init
- Sensitive data that shouldn't be in ONE database

✅ **Solution:** Use ONE.core SettingsStore for bootstrap settings

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    APP START                            │
└────────────────────┬────────────────────────────────────┘
                     │
         ┌───────────▼────────────┐
         │  PHASE 1: BOOTSTRAP    │
         │  (Pre-ONE Init)        │
         └───────────┬────────────┘
                     │
         ┌───────────▼────────────────────────────┐
         │  BootstrapSettingsStorage             │
         │  (ONE.core SettingsStore)             │
         │  ├─ Browser: localStorage             │
         │  ├─ Node.js: JSON file                │
         │  └─ React Native: SecureStore         │
         └───────────┬────────────────────────────┘
                     │
         ┌───────────▼────────────┐
         │  Bootstrap Settings:   │
         │  • Theme               │
         │  • Last user           │
         │  • Instance config     │
         │  • Credentials         │
         └───────────┬────────────┘
                     │
         ┌───────────▼────────────┐
         │  Initialize ONE        │
         │  Instance              │
         └───────────┬────────────┘
                     │
         ┌───────────▼────────────┐
         │  PHASE 2: APPLICATION  │
         │  (Post-ONE Init)       │
         └───────────┬────────────┘
                     │
         ┌───────────▼────────────────────────────┐
         │  OneCoreSettingsStorage               │
         │  (ONE.core Versioned Objects)         │
         │  ├─ AppSettings recipe                │
         │  ├─ Versioned & synced                │
         │  └─ User-specific                     │
         └───────────┬────────────────────────────┘
                     │
         ┌───────────▼────────────┐
         │  Application Settings: │
         │  • App preferences     │
         │  • Network settings    │
         │  • AI configuration    │
         │  • Chat preferences    │
         └────────────────────────┘
```

---

## Settings Split

### Phase 1: Bootstrap Settings (SettingsStore)

**Storage**: ONE.core SettingsStore (localStorage, file, SecureStore)
**Available**: Before ONE init
**Use for**: Bootstrap, credentials, platform config

```typescript
interface BootstrapSettings {
    theme?: 'light' | 'dark' | 'auto';
    lastUser?: string;
    lastInstancePath?: string;
    instanceConfig?: {
        commServerUrl?: string;
        discoveryPort?: number;
        discoveryEnabled?: boolean;
    };
    credentials?: {
        [provider: string]: string;  // API keys
    };
    platform?: {
        [key: string]: any;  // Platform-specific
    };
}
```

### Phase 2: Application Settings (Versioned Objects)

**Storage**: ONE.core versioned objects (AppSettings)
**Available**: After ONE init
**Use for**: User preferences, app configuration

```typescript
interface Settings {
    app: {
        theme, language, notifications, ...
    };
    device: {
        discoveryEnabled, autoConnect, ...
    };
    network: {
        commServerUrl, autoReconnect, ...
    };
    ai: {
        enabled, provider, model, ...
    };
    privacy: {
        encryptStorage, sendAnalytics, ...
    };
    chat: {
        enterToSend, showReadReceipts, ...
    };
}
```

---

## Implementation

### Complete Example

```typescript
import { BootstrapSettingsStorage, OneCoreSettingsStorage, SettingsPlan } from '@settings/core';
import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';
import { registerRecipes } from '@refinio/one.core/lib/recipes.js';
import { LAMA_CORE_RECIPES } from '@lama/core/recipes';

async function initializeApp() {
    // ========================================
    // PHASE 1: BOOTSTRAP (Pre-ONE Init)
    // ========================================

    console.log('Phase 1: Loading bootstrap settings...');

    // Create bootstrap settings storage
    const bootstrapStorage = new BootstrapSettingsStorage(SettingsStore);

    // Get theme and apply immediately
    const theme = await bootstrapStorage.getTheme();
    applyTheme(theme);  // Apply before UI loads

    // Get last user for pre-filling
    const lastUser = await bootstrapStorage.getLastUser();
    const lastInstancePath = await bootstrapStorage.getLastInstancePath();

    // Get instance configuration
    const instanceConfig = await bootstrapStorage.getInstanceConfig();

    // Show user selection screen
    const { selectedUser, instancePath } = await showUserSelectionScreen({
        defaultUser: lastUser,
        defaultPath: lastInstancePath
    });

    // Save selections for next time
    await bootstrapStorage.setLastUser(selectedUser);
    await bootstrapStorage.setLastInstancePath(instancePath);

    // ========================================
    // Initialize ONE Instance
    // ========================================

    console.log('Initializing ONE instance...');

    // Register recipes (includes AppSettingsRecipe)
    await registerRecipes(LAMA_CORE_RECIPES);

    // Initialize ONE with bootstrap config
    const oneInstance = await initializeONE({
        user: selectedUser,
        instancePath: instancePath,
        commServerUrl: instanceConfig?.commServerUrl,
        discoveryPort: instanceConfig?.discoveryPort,
        discoveryEnabled: instanceConfig?.discoveryEnabled
    });

    // ========================================
    // PHASE 2: APPLICATION (Post-ONE Init)
    // ========================================

    console.log('Phase 2: Loading application settings...');

    // Create application settings storage
    const deps = {
        storeVersionedObject,
        getObjectByIdHash,
        calculateIdHashOfObj
    };
    const appStorage = new OneCoreSettingsStorage(deps, instanceOwnerIdHash);

    // Create and initialize SettingsPlan
    const settingsPlan = new SettingsPlan(appStorage);
    await settingsPlan.init();

    // Application settings now available
    const appSettings = await settingsPlan.getAllSettings({});
    console.log('Application settings loaded:', appSettings.settings);

    return {
        bootstrapStorage,
        settingsPlan,
        oneInstance
    };
}

// Usage
const app = await initializeApp();

// Later: Update bootstrap settings
await app.bootstrapStorage.setTheme('dark');

// Later: Update application settings
await app.settingsPlan.setSetting({
    category: 'app',
    key: 'language',
    value: 'de'
});
```

---

## API Reference

### BootstrapSettingsStorage

```typescript
class BootstrapSettingsStorage {
    constructor(settingsStore: SettingsStoreApi)

    // General
    async getAll(): Promise<BootstrapSettings>
    async setAll(settings: BootstrapSettings): Promise<void>
    async get<K>(key: K): Promise<BootstrapSettings[K]>
    async set<K>(key: K, value: BootstrapSettings[K]): Promise<void>

    // Theme
    async getTheme(): Promise<'light' | 'dark' | 'auto'>
    async setTheme(theme: 'light' | 'dark' | 'auto'): Promise<void>

    // User/Instance
    async getLastUser(): Promise<string | undefined>
    async setLastUser(user: string | undefined): Promise<void>
    async getLastInstancePath(): Promise<string | undefined>
    async setLastInstancePath(path: string | undefined): Promise<void>

    // Instance Config
    async getInstanceConfig(): Promise<InstanceConfig>
    async setInstanceConfig(config: InstanceConfig): Promise<void>

    // Credentials (sensitive)
    async getCredential(provider: string): Promise<string | undefined>
    async setCredential(provider: string, credential: string | undefined): Promise<void>
    async clearCredentials(): Promise<void>

    // Platform-specific
    async getPlatformSetting(key: string): Promise<any>
    async setPlatformSetting(key: string, value: any): Promise<void>

    // Maintenance
    async clear(): Promise<void>
    async reset(): Promise<void>
}
```

### OneCoreSettingsStorage

See `USAGE-WITH-ONE-CORE.md` for full API.

---

## Common Patterns

### 1. Theme Before UI Load

```typescript
const bootstrapStorage = new BootstrapSettingsStorage(SettingsStore);
const theme = await bootstrapStorage.getTheme();

// Apply immediately, before rendering UI
document.documentElement.setAttribute('data-theme', theme);
```

### 2. Recent User Pre-fill

```typescript
const lastUser = await bootstrapStorage.getLastUser();

// Show login screen with pre-filled email
const user = await showLoginScreen({ defaultEmail: lastUser });

// Save for next time
await bootstrapStorage.setLastUser(user.email);
```

### 3. Instance Selection

```typescript
const lastPath = await bootstrapStorage.getLastInstancePath();

// Show instance selector
const path = await showInstanceSelector({ defaultPath: lastPath });

// Save selection
await bootstrapStorage.setLastInstancePath(path);

// Initialize ONE with selected path
const oneInstance = await initializeONE({ storagePath: path });
```

### 4. API Keys (Sensitive)

```typescript
// Store API key (not in ONE database!)
await bootstrapStorage.setCredential('anthropic', apiKey);

// Retrieve for use
const apiKey = await bootstrapStorage.getCredential('anthropic');

// Clear sensitive data
await bootstrapStorage.clearCredentials();
```

### 5. Discovery Before Init

```typescript
const config = await bootstrapStorage.getInstanceConfig();

// Initialize ONE with discovery settings
const oneInstance = await initializeONE({
    discoveryEnabled: config?.discoveryEnabled,
    discoveryPort: config?.discoveryPort
});
```

---

## Decision Matrix

**Use BootstrapSettings (SettingsStore) when:**
- ✅ Needed before ONE instance initialization
- ✅ Sensitive data (credentials, API keys)
- ✅ Should not be in ONE database
- ✅ Platform/instance configuration
- ✅ User selection/recent users

**Use AppSettings (Versioned Objects) when:**
- ✅ Needed after ONE instance initialization
- ✅ User-specific preferences
- ✅ Should be versioned and synced
- ✅ Non-sensitive application settings
- ✅ Can be in ONE database

**Examples:**

| Setting | Storage | Reason |
|---------|---------|--------|
| Theme | Bootstrap | Before UI loads |
| Language | AppSettings | After init, user-specific |
| Last user email | Bootstrap | Before login |
| API key | Bootstrap | Sensitive, not in ONE DB |
| Discovery enabled (init) | Bootstrap | Required for ONE init |
| Discovery enabled (user pref) | AppSettings | User preference after init |
| CommServer URL (init) | Bootstrap | Required for ONE init |
| Auto-reconnect | AppSettings | User preference |
| Notifications | AppSettings | User preference |

---

## Migration

### From Platform-Specific Storage

**Before:**
```typescript
// Expo
const storage = new ExpoSettingsStorage();

// All settings in one place
```

**After:**
```typescript
// Phase 1: Bootstrap
const bootstrapStorage = new BootstrapSettingsStorage(SettingsStore);

// Phase 2: Application
const appStorage = new OneCoreSettingsStorage(deps, ownerIdHash);
const settingsPlan = new SettingsPlan(appStorage);
```

**Migration steps:**
1. Identify which settings are needed pre-init
2. Move those to BootstrapSettings
3. Keep rest in AppSettings
4. Update initialization flow

---

## Best Practices

### 1. Minimize Bootstrap Settings

Only put in BootstrapSettings what's absolutely necessary before ONE init.

### 2. Sensitive Data in Bootstrap

API keys, credentials → BootstrapSettings (outside ONE database)

### 3. User Preferences in App

User-specific preferences → AppSettings (versioned, synced)

### 4. Theme Handling

```typescript
// Bootstrap: Initial theme (before UI)
const initialTheme = await bootstrapStorage.getTheme();

// After login: User's saved theme preference
const userTheme = await settingsPlan.getSetting({
    category: 'app',
    key: 'theme'
});

// If user has preference, use it and save to bootstrap
if (userTheme.value !== initialTheme) {
    await bootstrapStorage.setTheme(userTheme.value);
}
```

### 5. Instance Config

```typescript
// Bootstrap: Config needed for init
const bootstrapConfig = await bootstrapStorage.getInstanceConfig();

// Initialize ONE
const oneInstance = await initializeONE(bootstrapConfig);

// Application: Additional network settings
const networkSettings = await settingsPlan.getCategory({
    category: 'network'
});
```

---

## Troubleshooting

### Settings not persisting (Bootstrap)

**Check:**
- Is SettingsStore available?
- Correct platform (browser/node/RN)?
- Storage permissions?

### Settings not persisting (Application)

**Check:**
- Is ONE instance initialized?
- Is AppSettingsRecipe registered?
- Correct ownerIdHash?

### Theme not applying

**Check:**
- Loading bootstrap theme before UI render?
- Applying to DOM before React mount?

---

## References

- `USAGE-WITH-ONE-CORE.md` - AppSettings usage
- `MIGRATION-TO-ONE-CORE.md` - Migration strategy
- `settings.core/src/storage/BootstrapSettingsStorage.ts` - Implementation
- `one.core/lib/system/settings-store.ts` - SettingsStore API
