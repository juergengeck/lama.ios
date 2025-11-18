# settings.core

Platform-agnostic settings management for LAMA using the unified plan-based architecture.

## Overview

`settings.core` is a new `*.core` package that provides settings functionality across all LAMA platforms (Electron, Browser, React Native). It follows the same architectural principles as `chat.core`, `connection.core`, etc.

## Why settings.core?

Previously, settings were **not** extracted into a separate package. Each platform (lama, lama.cube, lama.electron) had its own settings implementation. This package unifies them.

## Architecture

```
┌──────────────────────────────────────────┐
│  Platform UI (React components)          │
│  - useSettings() hook                    │
│  - Settings screens                      │
└──────────────────┬───────────────────────┘
                   │
┌──────────────────▼───────────────────────┐
│  SettingsPlan (Business Logic)           │
│  - getSetting()                          │
│  - setSetting()                          │
│  - getCategory()                         │
│  - resetSettings()                       │
└──────────────────┬───────────────────────┘
                   │
┌──────────────────▼───────────────────────┐
│  SettingsStorage (Platform Adapter)      │
│  - ExpoSettingsStorage (React Native)    │
│  - NodeSettingsStorage (Electron)        │
│  - IndexedDBSettingsStorage (Browser)    │
└──────────────────────────────────────────┘
```

## Key Features

1. **Platform-agnostic**: Same SettingsPlan works across all platforms
2. **Type-safe**: Full TypeScript support with validated keys
3. **Encrypted storage**: Uses platform-specific secure storage (Expo SecureStore, etc.)
4. **Validation**: Settings are validated before being saved
5. **Events**: Subscribe to setting changes for real-time updates
6. **Defaults**: Sensible defaults for all settings
7. **Categories**: Settings organized into logical groups

## Settings Categories

### 1. App Settings (`settings.app`)

UI and general app preferences:
- `theme`: 'light' | 'dark' | 'auto'
- `language`: 'en' | 'de' | 'es' | 'fr'
- `notifications`: boolean
- `soundEnabled`: boolean
- `vibrationEnabled`: boolean
- `compactMode`: boolean
- `showTimestamps`: boolean
- `dateFormat`: '12h' | '24h'

### 2. Device Settings (`settings.device`)

Device discovery and pairing:
- `discoveryEnabled`: boolean (default: **false** for privacy)
- `discoveryPort`: number (default: 49497)
- `autoConnect`: boolean
- `addOnlyConnectedDevices`: boolean
- `showOfflineDevices`: boolean
- `discoveryTimeout`: number (milliseconds)

**IMPORTANT**: Discovery is disabled by default for:
- Privacy (don't broadcast presence)
- Security (only connect to known devices)
- Battery conservation (discovery is power-intensive)

### 3. Network Settings (`settings.network`)

Connection and transport settings:
- `commServerUrl`: string (default: 'wss://comm10.dev.refinio.one')
- `autoReconnect`: boolean
- `connectionTimeout`: number (milliseconds)
- `enableWebSocket`: boolean
- `enableQUIC`: boolean
- `enableBluetooth`: boolean

### 4. AI Settings (`settings.ai`)

LLM and AI assistant configuration:
- `enabled`: boolean (default: **false**, opt-in)
- `provider`: 'ollama' | 'lmstudio' | 'claude' | 'openai'
- `model`: string
- `temperature`: number (0-2)
- `maxTokens`: number
- `streamResponses`: boolean
- `autoSummarize`: boolean
- `keywordExtraction`: boolean

### 5. Privacy Settings (`settings.privacy`)

Security and privacy controls:
- `encryptStorage`: boolean
- `requirePINOnStartup`: boolean
- `autoLockTimeout`: number (minutes, 0 = never)
- `sendAnalytics`: boolean (default: **false**)
- `sendCrashReports`: boolean (default: **false**)

### 6. Chat Settings (`settings.chat`)

Messaging preferences:
- `enterToSend`: boolean
- `showReadReceipts`: boolean
- `groupMessagesBy`: 'none' | 'hour' | 'day'
- `maxHistoryDays`: number (0 = unlimited)
- `autoDownloadMedia`: boolean
- `maxMediaSize`: number (MB)

## Usage

### Creating a Platform Storage Adapter

Each platform implements the `SettingsStorage` interface:

```typescript
import type { SettingsStorage } from '@settings/core';
import * as SecureStore from 'expo-secure-store';

export class ExpoSettingsStorage implements SettingsStorage {
  async get(category, key) {
    const stored = await SecureStore.getItemAsync(`settings.${category}`);
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed[key] ?? null;
    }
    return null;
  }

  async set(category, key, value) {
    const stored = await SecureStore.getItemAsync(`settings.${category}`);
    const current = stored ? JSON.parse(stored) : {};
    current[key] = value;
    await SecureStore.setItemAsync(`settings.${category}`, JSON.stringify(current));
  }

  // ... implement other methods
}
```

### Initializing SettingsPlan

```typescript
import { SettingsPlan } from '@settings/core';
import { ExpoSettingsStorage } from './ExpoSettingsStorage';

const storage = new ExpoSettingsStorage();
const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();
```

### Using in Components (React)

```typescript
import { useSettings } from '@hooks/useSettings';

function SettingsScreen() {
  const { settings, updateSetting } = useSettings();

  return (
    <Switch
      value={settings?.device.discoveryEnabled}
      onValueChange={(enabled) =>
        updateSetting('device', 'discoveryEnabled', enabled)
      }
    />
  );
}
```

### Using in Plans

Settings can be accessed from other plans:

```typescript
import { SettingsPlan } from '@settings/core';

class MyPlan {
  constructor(
    private settingsPlan: SettingsPlan
  ) {}

  async doSomething() {
    const result = await this.settingsPlan.getSetting({
      category: 'network',
      key: 'commServerUrl'
    });

    const url = result.value;
    // Use the setting...
  }
}
```

## API Reference

### SettingsPlan Methods

#### `getSetting<K>(request: GetSettingRequest<K>): Promise<GetSettingResponse<K>>`

Get a single setting value.

```typescript
const result = await settingsPlan.getSetting({
  category: 'app',
  key: 'theme'
});
console.log(result.value); // 'light' | 'dark' | 'auto'
```

#### `setSetting<K>(request: SetSettingRequest<K>): Promise<SetSettingResponse>`

Set a single setting value (with validation).

```typescript
const result = await settingsPlan.setSetting({
  category: 'app',
  key: 'theme',
  value: 'dark'
});
console.log(result.success); // true or false
console.log(result.error); // Error message if validation failed
```

#### `getCategory<K>(request: GetCategoryRequest<K>): Promise<GetCategoryResponse<K>>`

Get all settings for a category.

```typescript
const result = await settingsPlan.getCategory({
  category: 'device'
});
console.log(result.settings); // DeviceSettings object
```

#### `setCategory<K>(request: SetCategoryRequest<K>): Promise<SetCategoryResponse>`

Set all settings for a category.

```typescript
const result = await settingsPlan.setCategory({
  category: 'device',
  settings: {
    discoveryEnabled: true,
    discoveryPort: 49497,
    autoConnect: true,
    // ... other device settings
  }
});
```

#### `getAllSettings(request: GetAllSettingsRequest): Promise<GetAllSettingsResponse>`

Get all settings across all categories.

```typescript
const result = await settingsPlan.getAllSettings({});
console.log(result.settings); // Complete Settings object
```

#### `setAllSettings(request: SetAllSettingsRequest): Promise<SetAllSettingsResponse>`

Set all settings (useful for importing/exporting).

```typescript
const result = await settingsPlan.setAllSettings({
  settings: completeSettingsObject
});
```

#### `resetSettings(request: ResetSettingsRequest): Promise<ResetSettingsResponse>`

Reset settings to defaults.

```typescript
// Reset single category
await settingsPlan.resetSettings({ category: 'device' });

// Reset all
await settingsPlan.resetSettings({});
```

#### `addEventListener(listener: SettingsEventListener): () => void`

Subscribe to settings changes.

```typescript
const unsubscribe = settingsPlan.addEventListener((event) => {
  console.log('Event type:', event.type); // 'changed' | 'reset' | 'loaded'
  console.log('Category:', event.category);
  console.log('Key:', event.key);
  console.log('New value:', event.value);
  console.log('Old value:', event.oldValue);
});

// Later: unsubscribe()
```

## Validation

Settings are automatically validated:

```typescript
// ❌ Invalid - validation error
await settingsPlan.setSetting({
  category: 'app',
  key: 'theme',
  value: 'invalid' // Not one of 'light' | 'dark' | 'auto'
});
// Returns: { success: false, error: 'Invalid theme value' }

// ✅ Valid
await settingsPlan.setSetting({
  category: 'app',
  key: 'theme',
  value: 'dark'
});
// Returns: { success: true }
```

Validation rules (see `utils/defaults.ts`):
- Theme must be 'light' | 'dark' | 'auto'
- Language must be 'en' | 'de' | 'es' | 'fr'
- Discovery port must be 1024-65535
- CommServer URL must start with ws:// or wss://
- Temperature must be 0-2
- Timeouts must be >= 1000ms
- And more...

## Type Safety

Full TypeScript support:

```typescript
// ✅ Type-safe access
settings.app.theme // Type: 'light' | 'dark' | 'auto'
settings.device.discoveryEnabled // Type: boolean
settings.network.commServerUrl // Type: string

// ❌ Compile errors
settings.app.invalidKey // Error: Property 'invalidKey' does not exist
settings.device.theme // Error: Property 'theme' does not exist on type 'DeviceSettings'
```

## Default Values

All settings have sensible defaults (see `utils/defaults.ts`):

- **Discovery disabled by default**: Privacy, security, battery
- **AI disabled by default**: Opt-in feature
- **Analytics disabled by default**: Privacy-first
- **Auto-reconnect enabled**: Better UX
- **Notifications enabled**: Expected behavior
- **Theme auto**: Follows system preference

## Platform Integration

### React Native (lama.app)

```typescript
// src/storage/ExpoSettingsStorage.ts
import * as SecureStore from 'expo-secure-store';
export class ExpoSettingsStorage implements SettingsStorage {
  // Uses Expo SecureStore for encrypted storage
}

// src/providers/OneProvider.tsx
const storage = new ExpoSettingsStorage();
const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();
```

### Electron (lama.electron)

```typescript
// Use ONE.core SettingsStore with Node.js filesystem
import { SettingsStore } from '@refinio/one.core/lib/settings-store';
export class NodeSettingsStorage implements SettingsStorage {
  // Uses SettingsStore which saves to filesystem
}
```

### Browser (lama.browser)

```typescript
// Use IndexedDB for persistent storage
export class IndexedDBSettingsStorage implements SettingsStorage {
  // Uses IndexedDB API
}
```

## File Structure

```
settings.core/
├── package.json
├── tsconfig.json
├── README.md
├── CLAUDE.md (this file)
└── src/
    ├── index.ts               # Main exports
    ├── types/
    │   └── settings.ts        # Type definitions
    ├── plans/
    │   └── SettingsPlan.ts    # Main plan implementation
    └── utils/
        └── defaults.ts        # Default values and validation
```

## Testing

```bash
cd settings.core
npm install
npm run build
npm test
```

## Migration Guide

### From Legacy Settings

If you have existing settings code:

**Before** (legacy):
```typescript
const settingsManager = new SettingsManager();
await settingsManager.init(instance);
const theme = await settingsManager.getSetting('theme');
await settingsManager.setSetting('theme', 'dark');
```

**After** (settings.core):
```typescript
const storage = new ExpoSettingsStorage();
const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();

const result = await settingsPlan.getSetting({ category: 'app', key: 'theme' });
const theme = result.value;

await settingsPlan.setSetting({ category: 'app', key: 'theme', value: 'dark' });
```

### Adding New Settings

1. Add to type definitions (`types/settings.ts`)
2. Add default value (`utils/defaults.ts`)
3. Add validation rule if needed (`utils/defaults.ts`)
4. Update TypeScript will catch any missing updates

## Best Practices

1. **Initialize early**: Settings should load before auth (no login required)
2. **Use categories**: Group related settings together
3. **Validate inputs**: Always validate before saving
4. **Subscribe to changes**: Use event listeners for reactive updates
5. **Fail gracefully**: If storage fails, fall back to defaults
6. **Type safety**: Use TypeScript strictly typed keys
7. **Privacy first**: Disable features by default, make them opt-in

## Common Patterns

### Loading Settings on App Start

```typescript
// In OneProvider or similar
useEffect(() => {
  const initSettings = async () => {
    const storage = new ExpoSettingsStorage();
    const plan = new SettingsPlan(storage);
    await plan.init();
    setSettingsPlan(plan);

    // Subscribe to changes
    plan.addEventListener((event) => {
      // Update UI when settings change
    });
  };

  initSettings();
}, []);
```

### Settings UI Pattern

```typescript
function SettingsScreen() {
  const { settings, updateSetting } = useSettings();

  return (
    <Switch
      value={settings?.device.discoveryEnabled}
      onValueChange={(enabled) =>
        updateSetting('device', 'discoveryEnabled', enabled)
      }
    />
  );
}
```

### Conditional Features Based on Settings

```typescript
function ChatScreen() {
  const { settings } = useSettings();

  // Only show AI features if enabled
  if (settings?.ai.enabled) {
    return <AIAssistantButton />;
  }

  return null;
}
```

## Future Enhancements

- Settings sync across devices
- Settings import/export
- Settings profiles (work, personal, etc.)
- Settings history/undo
- Remote settings management
- A/B testing framework

## Related Documentation

- `../ARCHITECTURE.md` - Overall LAMA architecture
- `../chat.core/CLAUDE.md` - Similar plan-based package
- `../lama.app/CLAUDE.md` - React Native integration
- `README.md` - Quick start guide
