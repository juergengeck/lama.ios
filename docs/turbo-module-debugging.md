# TurboModule Debugging Guide

This document provides troubleshooting steps for diagnosing and fixing TurboModule loading issues in the lama.one app.

## Common Issues

### 1. TurboModule Not Found

**Symptoms:**
- Error: "TurboModule not found" or "Module X is not available"
- Module functions are undefined
- iOS builds but native functionality doesn't work

**Fixes:**
- Ensure the module is properly registered in the TurboModuleRegistry
- Check for proper imports in JavaScript code
- Verify native module implementation exists and compiles

### 2. Header File Issues

**Symptoms:**
- Build errors about missing header files
- Duplicate header errors
- "X.h file not found"

**Fixes:**
- Apply withLlamaFix.js and withUdpHeaderPaths.js plugins
- Run the fix-turbo-modules.sh script
- Check header search paths in Xcode

### 3. Implementation Issues

**Symptoms:**
- Missing methods at runtime
- Crash when calling module methods
- Native module available but methods throw errors

**Fixes:**
- Ensure method signatures match between JS and native code
- Check for proper method exports in the native module
- Verify method implementations are correct

## Debugging Steps

### 1. Check Module Availability

Add debugging code to check if modules are available:

```javascript
// For llama.rn
import { NativeModules } from 'react-native';
console.log('RNLlama available:', !!NativeModules.RNLlama);
console.log('RNLlama methods:', Object.keys(NativeModules.RNLlama || {}));

// For UDP modules
console.log('UDPModule available:', !!NativeModules.UDPModule);
console.log('UDPDirectModule available:', !!NativeModules.UDPDirectModule);
```

### 2. Inspect Native Registration

In AppDelegate.mm, ensure TurboModules are properly registered:

```objc
// Check if this block exists in AppDelegate.mm
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const std::string &)name
                                                      jsInvoker:(std::shared_ptr<facebook::react::CallInvoker>)jsInvoker
{
  // Custom TurboModules should be registered here
  if (name == "RNLlama") {
    return std::make_shared<facebook::react::NativeRNLlamaSpecJSI>(jsInvoker);
  }
  if (name == "UDPModule") {
    return UDPModuleModuleProvider(name, jsInvoker);
  }
  if (name == "UDPDirectModule") {
    return UDPDirectModuleModuleProvider(name, jsInvoker);
  }
  return nullptr;
}
```

### 3. Check Module Loading Order

The order of module loading can be important. Debug the initialization sequence:

```javascript
// Add near app startup
import { NativeModules, TurboModuleRegistry } from 'react-native';
console.log('[ModuleLoader] Pre-load check:', {
  UDPModuleNative: !!NativeModules.UDPModule,
  UDPDirectModuleNative: !!NativeModules.UDPDirectModule,
  RNLlamaNative: !!NativeModules.RNLlama,
  UDPModuleTurbo: !!TurboModuleRegistry.get('UDPModule'),
  UDPDirectModuleTurbo: !!TurboModuleRegistry.get('UDPDirectModule'),
  RNLlamaTurbo: !!TurboModuleRegistry.get('RNLlama')
});
```

## Fix Script Usage

The provided `fix-turbo-modules.sh` script will:

1. Clean build artifacts and Pod installation
2. Verify plugin configurations in app.json
3. Run Expo prebuild with a clean flag
4. Install dependencies with `pod install`
5. Build the app for the simulator

Usage:
```bash
./scripts/fix-turbo-modules.sh
```

## Manual Fixes

If the automated fixes don't work, try these manual steps:

1. Open the Xcode project:
   ```bash
   open ios/lama.xcworkspace
   ```

2. Select the "Pods" project and find the problematic module targets.

3. For each target:
   - Select the target
   - Go to "Build Settings"
   - Search for "Header Search Paths"
   - Add missing React paths
   - Search for "Preprocessor Macros"
   - Add `RCT_NEW_ARCH_ENABLED=1` if needed

4. Clean and rebuild the project from Xcode.

## Recent Changes

After React Native/Expo upgrades, TurboModules may need adjustments:

1. The TurboModule registry API might change
2. Header file locations might be different
3. The bridging mechanism between JS and native code might be updated

Always check the React Native upgrade guide for specific changes related to native modules.

## Additional Resources

- [React Native New Architecture Documentation](https://reactnative.dev/docs/the-new-architecture/landing-page)
- [TurboModule System Documentation](https://reactnative.dev/docs/the-new-architecture/pillars-turbomodules)
- [Expo Config Plugins Documentation](https://docs.expo.dev/guides/config-plugins/) 