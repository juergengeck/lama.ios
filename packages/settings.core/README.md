# settings.core

Platform-agnostic settings management for LAMA.

## Overview

`settings.core` provides a unified settings API across all LAMA platforms (Electron, Browser, React Native). It uses the plan-based architecture with dependency injection for storage, allowing each platform to provide its own storage implementation.

## Architecture

```
┌─────────────────────────────────────┐
│  Components (useSettings hook)      │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│  SettingsProvider (React Context)   │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│  SettingsPlan (Business Logic)      │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│  SettingsStorage (Platform-specific)│
│  - Expo SecureStore (React Native)  │
│  - ONE.core SettingsStore (Electron)│
│  - IndexedDB (Browser)              │
└─────────────────────────────────────┘
```

## Installation

```bash
cd settings.core
npm install
npm run build
```

## Usage

### 1. Implement Platform Storage

Each platform must implement the `SettingsStorage` interface:

```typescript
import type { SettingsStorage } from '@settings/core';

class ExpoSettingsStorage implements SettingsStorage {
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

### 2. Create SettingsPlan Instance

```typescript
import { SettingsPlan } from '@settings/core';

const storage = new ExpoSettingsStorage();
const settingsPlan = new SettingsPlan(storage);
await settingsPlan.init();
```

### 3. Use in Components

```typescript
import { useSettings } from '@hooks/useSettings';

function MyComponent() {
  const { settings, updateSetting } = useSettings();

  return (
    <Switch
      value={settings.device.discoveryEnabled}
      onValueChange={(enabled) =>
        updateSetting('device', 'discoveryEnabled', enabled)
      }
    />
  );
}
```

## Settings Categories

- **app**: Theme, language, notifications, UI preferences
- **device**: Device discovery, auto-connect, network settings
- **network**: CommServer URL, connection timeouts, protocols
- **ai**: LLM provider, model, temperature, streaming
- **privacy**: Encryption, PIN, auto-lock, analytics
- **chat**: Message grouping, history, media downloads

## API

### SettingsPlan Methods

```typescript
// Get single setting
await settingsPlan.getSetting({ category: 'app', key: 'theme' });

// Set single setting
await settingsPlan.setSetting({ category: 'app', key: 'theme', value: 'dark' });

// Get category
await settingsPlan.getCategory({ category: 'device' });

// Set category
await settingsPlan.setCategory({ category: 'device', settings: {...} });

// Get all
await settingsPlan.getAllSettings({});

// Set all
await settingsPlan.setAllSettings({ settings: {...} });

// Reset to defaults
await settingsPlan.resetSettings({ category: 'device' });
await settingsPlan.resetSettings({}); // Reset all

// Listen to changes
const unsubscribe = settingsPlan.addEventListener((event) => {
  console.log('Setting changed:', event);
});
```

## Default Values

All settings have sensible defaults:

- **Device discovery**: Disabled (privacy, security, battery)
- **Notifications**: Enabled
- **Theme**: Auto (follows system)
- **AI**: Disabled (opt-in)
- **Analytics**: Disabled (privacy-first)

See `src/utils/defaults.ts` for complete defaults.

## Validation

Settings are validated before being saved:

```typescript
// Invalid
await settingsPlan.setSetting({
  category: 'app',
  key: 'theme',
  value: 'invalid' // Error: Invalid theme value
});

// Valid
await settingsPlan.setSetting({
  category: 'app',
  key: 'theme',
  value: 'dark' // ✅
});
```

## Type Safety

Full TypeScript support with typed keys:

```typescript
// ✅ Type-safe
settings.app.theme // 'light' | 'dark' | 'auto'

// ❌ Compile error
settings.app.invalidKey // Property 'invalidKey' does not exist
```

## Platform Integration

### React Native (lama.app)

Uses Expo SecureStore for encrypted storage.

### Electron (lama.electron)

Uses ONE.core SettingsStore with Node.js filesystem.

### Browser (lama.browser)

Uses IndexedDB for persistent storage.

## Testing

```bash
npm test
```

## License

ISC
