# Settings Management System

## Overview

The settings management system provides a type-safe, centralized way to handle application settings. It uses a hybrid approach:
- Direct file system storage for boot-time critical settings
- PropertyTree for runtime settings once the instance is ready

## Core Features

1. **Boot-time Access**:
   - Direct file system storage for critical settings
   - No dependency on instance or PropertyTree during boot
   - Fast access to core UI settings
   - Secure storage for sensitive data

2. **Type Safety**:
   - Full TypeScript type coverage
   - Compile-time checking of setting keys and values
   - Clear interfaces for all settings

3. **Security**:
   - Separate secure storage directory
   - Direct file system access for API keys
   - Encrypted storage for sensitive data
   - No instance dependency for secure values

4. **Initialization**:
   - Two-phase initialization
   - Early boot phase for core settings
   - Runtime phase for other settings
   - Graceful handling of missing values

5. **Events**:
   - Settings update notifications
   - Error events
   - Type-safe event payloads

## Implementation

### 1. Storage Structure

```
${STORAGE.PRIVATE}/
  ├── settings/          # Core settings
  │   └── core.json     # Language, theme, etc.
  └── secure/           # Secure storage
      ├── anthropic.json
      ├── openai.json
      └── ...
```

### 2. Settings Types (`src/settings/types.ts`)

```typescript
export interface Settings {
  system: {
    language: string;
    darkMode: boolean;
    version: number;
  };
  ai: {
    providers: {
      anthropic?: AnthropicProviderConfig;
      openai?: OpenAIProviderConfig;
      huggingface?: HuggingFaceProviderConfig;
      cloud?: CloudProviderConfig;
      local?: LocalProviderConfig;
    };
    summaryConfig: {
      enabled: boolean;
      maxTokens: number;
      temperature: number;
      topP: number;
      frequencyPenalty: number;
      presencePenalty: number;
    };
    version: number;
  };
}
```

### 3. Settings Manager (`src/settings/SettingsManager.ts`)

Core functionality:
- Direct storage for boot-time settings
- Secure storage for sensitive data
- PropertyTree for runtime settings
- Type-safe operations
- Event emission
- Error handling

```typescript
class SettingsManager {
  // Storage paths
  private settingsDir: string | null = null;
  private secureDir: string | null = null;
  private propertyTree: PropertyTreeStore | null = null;

  // Core methods
  async initializeCore(): Promise<void>;
  async initialize(): Promise<void>;
  
  // Direct storage methods
  async getCoreSettings(): Promise<CoreSettings | null>;
  async setCoreSettings(settings: CoreSettings): Promise<void>;
  
  // Secure storage methods
  async getSecureValue(key: string): Promise<string | null>;
  async setSecureValue(key: string, value: string): Promise<void>;
  
  // PropertyTree methods
  async getValue<K extends keyof Settings>(key: K): Promise<Settings[K] | null>;
  async setValue<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void>;
  async deleteSetting(key: string): Promise<void>;
}
```

## Usage Examples

### 1. Boot-time Settings

```typescript
// Initialize core settings
const settingsManager = new SettingsManager();
await settingsManager.initializeCore();

// Get core settings
const system = await settingsManager.getValue('system');
const language = system?.language;
const darkMode = system?.darkMode;

// Update core settings
await settingsManager.setValue('system', {
  ...DEFAULT_SETTINGS.system,
  language: 'de'
});
```

### 2. Secure Settings

```typescript
// Store API key
await settingsManager.setSecureValue('anthropic', 'sk-...');

// Get API key
const apiKey = await settingsManager.getSecureValue('anthropic');
```

### 3. Runtime Settings

```typescript
// Set PropertyTree once instance is ready
settingsManager.setPropertyTree(instance.propertyTree);

// Initialize other settings
await settingsManager.initialize();

// Get AI settings
const ai = await settingsManager.getValue('ai');
```

## Best Practices

1. **Boot-time Access**:
   - Use direct storage for critical settings
   - Keep boot-time settings minimal
   - Only store what's needed for UI initialization

2. **Secure Storage**:
   - Always use `setSecureValue` for API keys
   - Never store sensitive data in regular settings
   - Clear secure values when no longer needed

3. **Runtime Settings**:
   - Wait for PropertyTree before accessing non-core settings
   - Use type-safe methods
   - Handle missing values gracefully

4. **Error Handling**:
   - Listen for `onError` events
   - Provide fallback values
   - Handle initialization failures gracefully

## Migration Strategy

### 1. Data Migration

For settings schema changes:
1. Increment `version` in system settings
2. Add migration logic in SettingsManager
3. Handle missing/changed fields gracefully
4. Preserve existing values where possible

### 2. Code Migration

For components using old settings:
1. Update imports to use new settings types
2. Use direct storage methods for boot-time settings
3. Update event listeners
4. Test with both old and new settings present

## Next Steps

1. **Testing**:
   - Add unit tests for direct storage
   - Test boot-time initialization
   - Verify secure storage encryption

2. **Documentation**:
   - Document storage structure
   - Add migration guides
   - Update API reference

3. **UI Integration**:
   - Create settings UI components
   - Add validation
   - Implement import/export

4. **Monitoring**:
   - Add telemetry for settings usage
   - Track migration success
   - Monitor error rates 