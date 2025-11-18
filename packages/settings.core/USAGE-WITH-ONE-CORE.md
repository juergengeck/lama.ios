# Using settings.core with ONE.core Storage

**Status**: ✅ Implemented
**Date**: 2025-11-15

## Overview

settings.core now supports ONE.core-based storage through `OneCoreSettingsStorage`. This replaces platform-specific adapters with a single unified implementation that works across all platforms.

## Quick Start

### 1. Install Dependencies

Your consuming project needs:
```json
{
  "dependencies": {
    "@settings/core": "file:../settings.core",
    "@lama/core": "file:../lama.core",
    "@refinio/one.core": "...",
    "@refinio/one.models": "..."
  }
}
```

### 2. Register AppSettingsRecipe

The `AppSettingsRecipe` must be registered with ONE.core during initialization:

```typescript
import { registerRecipes } from '@refinio/one.core/lib/recipes.js';
import { LAMA_CORE_RECIPES } from '@lama/core/recipes';

// During ONE instance initialization
await registerRecipes(LAMA_CORE_RECIPES);
```

The `AppSettingsRecipe` is included in `LAMA_CORE_RECIPES`.

### 3. Create OneCoreSettingsStorage

```typescript
import { OneCoreSettingsStorage } from '@settings/core';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Create dependencies object
const deps = {
    storeVersionedObject,
    getObjectByIdHash,
    calculateIdHashOfObj
};

// Get instance owner ID hash (from ONE instance)
const ownerIdHash = instanceOwnerIdHash; // SHA256IdHash<Instance>

// Create storage adapter
const storage = new OneCoreSettingsStorage(deps, ownerIdHash);
```

### 4. Initialize SettingsPlan

```typescript
import { SettingsPlan } from '@settings/core';

const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();
```

### 5. Use in Your App

```typescript
// Get a setting
const result = await settingsPlan.getSetting({
    category: 'app',
    key: 'theme'
});
console.log(result.value); // 'light' | 'dark' | 'auto'

// Set a setting
await settingsPlan.setSetting({
    category: 'app',
    key: 'theme',
    value: 'dark'
});

// Get all settings
const allSettings = await settingsPlan.getAllSettings({});
console.log(allSettings.settings.app.theme);
```

## Architecture

### Data Flow

```
SettingsPlan
  ↓
OneCoreSettingsStorage (adapter)
  ↓
ONE.core versioned objects
  ↓
Platform storage (automatic)
  ├─ Node.js: Filesystem
  ├─ Browser: IndexedDB
  └─ React Native: Platform storage
```

### Storage Structure

Settings are stored as a single flattened `AppSettings` versioned object:

```typescript
{
    $type$: 'AppSettings',
    owner: 'abc123...', // Instance owner ID hash (ID field)
    theme: 'dark',
    language: 'en',
    discoveryEnabled: false,
    commServerUrl: 'wss://...',
    // ... all settings flattened
}
```

**Benefits:**
- Simple ONE.core recipe (no nested structures)
- Single object = atomic updates
- Automatic versioning and history
- Direct retrieval (fast)

### Conversion Layer

`OneCoreSettingsStorage` converts between formats:

- **External API**: Nested structure (Settings interface)
  ```typescript
  {
      app: { theme: 'dark', ... },
      device: { discoveryEnabled: false, ... },
      network: { commServerUrl: 'wss://...', ... },
      // ...
  }
  ```

- **Internal Storage**: Flat structure (AppSettings object)
  ```typescript
  {
      $type$: 'AppSettings',
      owner: '...',
      theme: 'dark',
      discoveryEnabled: false,
      commServerUrl: 'wss://...',
      // ...
  }
  ```

## API

### OneCoreSettingsStorage

```typescript
class OneCoreSettingsStorage implements SettingsStorage {
    constructor(
        deps: OneCoreSettingsDeps,
        ownerIdHash: string
    )

    async get(category, key): Promise<value | null>
    async set(category, key, value): Promise<void>
    async getCategory(category): Promise<Settings[category] | null>
    async setCategory(category, settings): Promise<void>
    async getAll(): Promise<Settings | null>
    async setAll(settings): Promise<void>
    async clear(): Promise<void>
}
```

### OneCoreSettingsDeps

```typescript
interface OneCoreSettingsDeps {
    storeVersionedObject: (obj: any) => Promise<any>;
    getObjectByIdHash: (idHash: any) => Promise<any>;
    calculateIdHashOfObj: (obj: any) => Promise<any>;
}
```

## Performance

**Direct Retrieval Pattern:**
- Cache hit: <1ms (in-memory)
- Cache miss: ~15ms (ONE.core storage)
- First time: ~30ms (calculate ID hash + retrieve + create defaults)

**Caching:**
- ID hash cached after first calculation
- Settings cached in memory
- Cache invalidated on writes

## Migration from Platform-Specific Storage

### Before (Platform-Specific)

```typescript
// React Native
import { ExpoSettingsStorage } from './storage/ExpoSettingsStorage';
const storage = new ExpoSettingsStorage();

// Browser
import { IndexedDBSettingsStorage } from './storage/IndexedDBSettingsStorage';
const storage = new IndexedDBSettingsStorage();

// Node.js
import { NodeSettingsStorage } from './storage/NodeSettingsStorage';
const storage = new NodeSettingsStorage();
```

### After (ONE.core)

```typescript
// All platforms use the same code!
import { OneCoreSettingsStorage } from '@settings/core';

const deps = { storeVersionedObject, getObjectByIdHash, calculateIdHashOfObj };
const storage = new OneCoreSettingsStorage(deps, ownerIdHash);
```

**No platform-specific code needed!**

## Complete Example

```typescript
import { SettingsPlan, OneCoreSettingsStorage } from '@settings/core';
import { registerRecipes } from '@refinio/one.core/lib/recipes.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { LAMA_CORE_RECIPES } from '@lama/core/recipes';

async function initializeSettings(instanceOwnerIdHash) {
    // 1. Register recipes
    await registerRecipes(LAMA_CORE_RECIPES);

    // 2. Create ONE.core dependencies
    const deps = {
        storeVersionedObject,
        getObjectByIdHash,
        calculateIdHashOfObj
    };

    // 3. Create storage adapter
    const storage = new OneCoreSettingsStorage(deps, instanceOwnerIdHash);

    // 4. Create and initialize SettingsPlan
    const settingsPlan = new SettingsPlan(storage);
    await settingsPlan.init();

    return settingsPlan;
}

// Usage
const settingsPlan = await initializeSettings(ownerIdHash);

// Get settings
const theme = await settingsPlan.getSetting({ category: 'app', key: 'theme' });

// Set settings
await settingsPlan.setSetting({ category: 'app', key: 'theme', value: 'dark' });

// Subscribe to changes
const unsubscribe = settingsPlan.addEventListener((event) => {
    console.log('Setting changed:', event);
});
```

## Versioning and History

Settings are automatically versioned by ONE.core:

```typescript
// Every update creates a new version
await settingsPlan.setSetting({ category: 'app', key: 'theme', value: 'dark' });
// Version 1 created

await settingsPlan.setSetting({ category: 'app', key: 'theme', value: 'light' });
// Version 2 created

// Previous versions are preserved in ONE.core storage
// (History retrieval API to be implemented if needed)
```

## Error Handling

```typescript
try {
    await settingsPlan.setSetting({
        category: 'app',
        key: 'theme',
        value: 'invalid' // Validation error
    });
} catch (error) {
    console.error('Failed to set setting:', error);
}

// Settings validation happens before storage
const result = await settingsPlan.setSetting({
    category: 'app',
    key: 'theme',
    value: 'purple' // Invalid
});

if (!result.success) {
    console.error('Validation error:', result.error);
}
```

## Best Practices

1. **Initialize early**: Settings should load before other app initialization
2. **Reuse instance**: Create one `SettingsPlan` instance and reuse it
3. **Subscribe to changes**: Use event listeners for reactive updates
4. **Handle failures gracefully**: Settings always fall back to defaults
5. **Validate before setting**: Use SettingsPlan API (automatic validation)

## Troubleshooting

### Settings not persisting

**Check:**
1. Is `AppSettingsRecipe` registered with ONE.core?
2. Is ONE instance initialized properly?
3. Is `ownerIdHash` correct (Instance owner)?

### Type errors

**Check:**
1. Are lama.core recipes registered?
2. Is `@OneObjectInterfaces.d.ts` included in tsconfig?
3. Are ONE.core types available?

### Performance issues

**Check:**
1. Are you reusing the `SettingsPlan` instance?
2. Is caching working (should be automatic)?
3. Are you calling `init()` only once?

## References

- `settings.core/MIGRATION-TO-ONE-CORE.md` - Migration guide
- `lama.core/models/settings/README.md` - Settings managers pattern
- `lama.core/recipes/AppSettingsRecipe.ts` - Recipe definition
- `lama.core/@OneObjectInterfaces.d.ts` - Type definitions
