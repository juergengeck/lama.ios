# Configuring llama.rn for iOS-only Usage

## Overview

This document describes how we configure the `llama.rn` turbo module for iOS-only usage in our Expo app. The configuration resolves two key issues:

1. **Double Header Import Issue**: Correcting incorrect path references in the XCFramework
2. **tvOS Exclusion**: Removing tvOS platform entries to ensure iOS-only usage

## Implementation

We use a streamlined Expo config plugin approach that handles all necessary modifications during the prebuild process.

### Key Components

1. **llama-module-plugin.js**: An Expo config plugin that:
   - Corrects double header import issues in the XCFramework
   - Removes tvOS platform entries from Info.plist
   - Updates the podspec to explicitly target iOS only
   - Sets up a header fix script to run during pod install

2. **ios-custom-modules/fix-llama-headers.sh**: A script that runs during pod install to fix header references

### How It Works

The plugin performs the following steps during prebuild:

1. **Info.plist Correction**:
```javascript
   // Fix the nested paths in Info.plist
   infoPlist = infoPlist
  .replace(/ios-arm64\/ios-arm64\/rnllama\.framework/g, 'ios-arm64/rnllama.framework')
     .replace(/ios-arm64_x86_64-simulator\/ios-arm64_x86_64-simulator\/rnllama\.framework/g, 'ios-arm64_x86_64-simulator/rnllama.framework');
   
   // Remove tvOS platform entries
   infoPlist = infoPlist.replace(/<dict>\s+<key>LibraryIdentifier<\/key>\s+<string>tvos[^<]*<\/string>[\s\S]*?<key>SupportedPlatform<\/key>\s+<string>tvos<\/string>[\s\S]*?<\/dict>/g, '');
   ```

2. **iOS-only Platform Configuration**:
   ```javascript
   // Update platforms to iOS only
   podspecContent = podspecContent.replace(/s\.platforms\s*=\s*\{[^}]*\}/g, 's.platforms    = { :ios => "13.0" }');
   
   // Add tvOS exclusion settings
   "EXCLUDED_ARCHS[sdk=appletvsimulator*]" => "arm64 x86_64",
   "EXCLUDED_ARCHS[sdk=appletvos*]" => "arm64",
   "SUPPORTED_PLATFORMS" => "iphoneos iphonesimulator"
   ```

3. **Fix-llama-headers.sh Integration**:
   The plugin sets up a hook to run the `fix-llama-headers.sh` script during pod install.

## Usage

1. Ensure your `app.config.js` includes the plugin:

```javascript
const withLlamaModule = require('./llama-module-plugin');

module.exports = ({ config }) => {
  // ... other config
  config = withLlamaModule(config);
  // ... other plugins
  return config;
};
```

2. Run expo prebuild:

```bash
npx expo prebuild
```

3. The plugin will automatically apply all necessary changes to:
   - Fix double header imports
   - Configure llama.rn for iOS-only usage
   - Set up the fix-llama-headers.sh script to run during pod install

## Benefits of this Approach

1. **Single Source of Truth**: All configuration is handled in one plugin
2. **Clean Prebuild Integration**: Works seamlessly with Expo's prebuild workflow
3. **iOS-only Focus**: Explicitly targets iOS and excludes tvOS to avoid build issues
4. **Simplified Maintenance**: Easier to update if needed with a single configuration point

This approach provides a clean, maintainable solution for using llama.rn in an iOS-only context while avoiding common build issues. 