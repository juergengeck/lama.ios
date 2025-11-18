# Migration to ONE.core Storage

**Date**: 2025-11-15
**Status**: In Progress

## Problem

settings.core currently uses platform-specific storage adapters that bypass ONE.core:

```
SettingsPlan
  ↓
SettingsStorage interface
  ↓
Platform-specific implementations:
  - ExpoSettingsStorage → SecureStore (React Native)
  - IndexedDBSettingsStorage → IndexedDB (Browser)
  - NodeSettingsStorage → Direct filesystem (Node.js)
```

**Issues:**
1. ❌ Bypasses ONE.core storage abstraction
2. ❌ No versioning or history
3. ❌ Platform-specific code duplication
4. ❌ Not following LAMA architecture pattern

## Solution

Use ONE.core versioned objects (same pattern as AISettings, GlobalLLMSettings):

```
SettingsPlan
  ↓
AppSettingsRecipe (ONE.core versioned object)
  ↓
storeVersionedObject / getObjectByIdHash
  ↓
ONE.core storage (platform-agnostic)
```

**Benefits:**
1. ✅ Unified storage through ONE.core
2. ✅ Automatic versioning and history
3. ✅ Platform-agnostic (ONE.core handles platform differences)
4. ✅ Follows established LAMA pattern
5. ✅ Direct retrieval (no queries needed)

## ONE.core API

### SettingsStore (Key-Value Store)

ONE.core provides `SettingsStore` for simple key-value settings:

```typescript
interface SettingStoreApi {
    getItem: (key: string) => Promise<string | AnyObject | undefined>;
    setItem: (key: string, value: string | AnyObject) => Promise<void>;
    removeItem: (key: string) => Promise<void>;
    clear: () => Promise<void>;
}
```

**Platform implementations:**
- Browser: localStorage
- Node.js: JSON file in private storage
- React Native: Platform-specific secure storage

### Versioned Objects (Recommended)

For structured settings with history, use ONE.core versioned objects:

```typescript
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Store settings
const settings = { $type$: 'AppSettings', owner: ownerIdHash, ...settingsData };
const result = await storeVersionedObject(settings);

// Retrieve settings (direct, no queries)
const idHash = await calculateIdHashOfObj({ $type$: 'AppSettings', owner: ownerIdHash });
const stored = await getObjectByIdHash(idHash);
```

## Migration Strategy

### Phase 1: Create Recipe & Types

Create `AppSettingsRecipe` in lama.core (or settings.core):

```typescript
// lama.core/recipes/AppSettingsRecipe.ts
export const AppSettingsRecipe = {
    $type$: 'AppSettings',
    owner: {
        type: 'IdHashRef',
        idHash: 'instance',  // Per ONE instance
        required: true,
        isId: true
    },
    // App settings
    theme: { type: 'string' },
    language: { type: 'string' },
    notifications: { type: 'boolean' },
    // Device settings
    discoveryEnabled: { type: 'boolean' },
    discoveryPort: { type: 'number' },
    // ... all other settings flattened
};
```

Add to `@OneObjectInterfaces.d.ts`:

```typescript
export interface AppSettings {
    $type$: 'AppSettings';
    owner: SHA256IdHash<Instance>;  // ID property
    // All settings fields
    theme: 'light' | 'dark' | 'auto';
    language: 'en' | 'de' | 'es' | 'fr';
    // ...
}
```

### Phase 2: Create ONE.core Storage Adapter

```typescript
// settings.core/src/storage/OneCoreSettingsStorage.ts
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { SettingsStorage } from '../types/settings.js';

export class OneCoreSettingsStorage implements SettingsStorage {
    private ownerIdHash: SHA256IdHash<Instance>;
    private cachedIdHash?: SHA256IdHash<AppSettings>;

    constructor(ownerIdHash: SHA256IdHash<Instance>) {
        this.ownerIdHash = ownerIdHash;
    }

    async getAll(): Promise<Settings | null> {
        const idHash = await this.getIdHash();
        try {
            const result = await getObjectByIdHash(idHash);
            return this.flatToNested(result.obj);
        } catch (error) {
            return null;  // Not found
        }
    }

    async setAll(settings: Settings): Promise<void> {
        const flat = this.nestedToFlat(settings);
        await storeVersionedObject({
            $type$: 'AppSettings',
            owner: this.ownerIdHash,
            ...flat
        });
    }

    // Helpers to convert between nested structure and flat ONE object
    private nestedToFlat(settings: Settings): Record<string, any> { /* ... */ }
    private flatToNested(obj: any): Settings { /* ... */ }

    private async getIdHash(): Promise<SHA256IdHash<AppSettings>> {
        if (!this.cachedIdHash) {
            this.cachedIdHash = await calculateIdHashOfObj({
                $type$: 'AppSettings',
                owner: this.ownerIdHash
            });
        }
        return this.cachedIdHash;
    }
}
```

### Phase 3: Update SettingsPlan

Simplify SettingsPlan to use ONE.core storage:

```typescript
// Consuming projects create storage adapter
import { OneCoreSettingsStorage } from '@settings/core/storage';

const storage = new OneCoreSettingsStorage(instanceIdHash);
const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();
```

### Phase 4: Remove Platform-Specific Adapters

Delete:
- `ExpoSettingsStorage`
- `IndexedDBSettingsStorage`
- `NodeSettingsStorage`

These are replaced by single `OneCoreSettingsStorage` that works everywhere.

## Alternative: SettingsStore API

For simpler use cases, could use ONE.core SettingsStore directly:

```typescript
import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';

// Simple key-value storage
await SettingsStore.setItem('settings', settingsObject);
const settings = await SettingsStore.getItem('settings');
```

**Pros:**
- Simpler implementation
- No recipe needed

**Cons:**
- No versioning/history
- No type safety from ONE.core
- Less consistent with other LAMA settings

**Recommendation**: Use versioned objects for consistency.

## Decision: Versioned Objects vs SettingsStore

**Use Versioned Objects** because:

1. **Consistency**: Matches AISettings, GlobalLLMSettings pattern
2. **History**: Automatic versioning of settings changes
3. **Type Safety**: Recipe validation ensures data integrity
4. **Recovery**: Can retrieve previous settings versions
5. **Architecture**: Aligns with LAMA's ONE.core-first approach

## Implementation Checklist

- [ ] Create `AppSettingsRecipe` in lama.core/recipes/
- [ ] Add `AppSettings` to `@OneObjectInterfaces.d.ts`
- [ ] Create `OneCoreSettingsStorage` adapter in settings.core
- [ ] Test with Node.js platform
- [ ] Test with Browser platform
- [ ] Test with React Native platform
- [ ] Update settings.core documentation
- [ ] Remove old platform-specific adapters
- [ ] Update consuming projects

## Breaking Changes

**Migration for consuming projects:**

**Before:**
```typescript
import { ExpoSettingsStorage } from './platform/storage';
const storage = new ExpoSettingsStorage();
```

**After:**
```typescript
import { OneCoreSettingsStorage } from '@settings/core/storage';
const storage = new OneCoreSettingsStorage(instanceIdHash);
```

The `SettingsPlan` API remains unchanged - only the storage adapter changes.

## Testing Strategy

1. **Unit tests**: Test OneCoreSettingsStorage adapter
2. **Integration tests**: Test with real ONE.core instances
3. **Platform tests**: Verify on Node.js, Browser, React Native
4. **Migration tests**: Test upgrading from old storage to new

## Timeline

1. **Phase 1**: Create recipe & types (30 min)
2. **Phase 2**: Implement adapter (1-2 hours)
3. **Phase 3**: Update SettingsPlan (30 min)
4. **Phase 4**: Test & cleanup (1-2 hours)

**Total**: ~4-5 hours

## References

- lama.core/models/settings/README.md - Settings managers pattern
- lama.core/models/settings/AISettingsManager.ts - Reference implementation
- one.core/lib/system/storage-base-common.d.ts - SettingStoreApi interface
- one.core/lib/storage-versioned-objects.ts - Versioned objects API
