# TurboModule Loading Fixes

This document summarizes the changes made to fix TurboModule loading issues after React Native and Expo upgrades.

## Issue Overview

After upgrading React Native and Expo, we encountered issues with several TurboModules not loading properly:

1. **llama.rn** - The native module for local LLM inference was not being properly loaded or registered
2. **UDPModule** - Custom UDP module for networking was available but missing required methods
3. **UDPDirectModule** - Direct buffer UDP module had registration issues

## Root Causes

The issues were primarily caused by:

1. **Header Search Path Issues** - The New Architecture requires specific header search paths for TurboModules
2. **Duplicate Header Files** - Build errors were occurring due to duplicate header file definitions
3. **Registration Discrepancies** - TurboModules were registered in different ways but not consistently
4. **Missing Preprocessor Definitions** - Some modules required RCT_NEW_ARCH_ENABLED=1 flag

## Implemented Fixes

### 1. Expo Config Plugins

We enhanced existing plugins and created new ones:

- **withLlamaFix.js** - Fixes header search paths and duplicate header issues for llama.rn
- **withUdpHeaderPaths.js** - Adds necessary header paths specific to UDP TurboModules

### 2. Build Process Improvements

- Created **fix-turbo-modules.sh** script to automate the fix process
- Updated app.json and app.plugin.js to include all necessary plugins
- Added proper Folly configuration flags to the build process

### 3. Debugging Infrastructure

Added new utilities to help diagnose TurboModule issues:

- **nativeModuleDebug.ts** - Utility for checking module availability
- **init.ts** - Added early checks during platform initialization
- **turbo-module-debugging.md** - Comprehensive debugging guide

## How to Apply the Fixes

1. Make sure all plugins are properly configured in app.json:
   ```json
   "plugins": [
     // ... other plugins
     "./udp-direct-module-plugin.js",
     "./llama-rn-plugin.js",
     "./plugins/withLlamaFix.js",
     "./plugins/withUdpHeaderPaths.js"
   ]
   ```

2. Run the fix script:
   ```bash
   ./scripts/fix-turbo-modules.sh
   ```

3. If issues persist, follow the debugging steps in docs/turbo-module-debugging.md

## Technical Details

### TurboModule Registration

For proper TurboModule registration in the New Architecture, modules must:

1. Be properly declared with the TurboModule spec
2. Have correct header search paths for React-related includes
3. Have consistent method signatures between JS and native
4. Be registered through both AppDelegate and JS modules

### Header Path Configuration

Critical header paths for TurboModules:
```
$(PODS_ROOT)/Headers/Public/React-Core
$(PODS_ROOT)/Headers/Public/React-RCTEventEmitter
$(PODS_ROOT)/Headers/Public/React-cxxreact
$(PODS_ROOT)/Headers/Public/React-jsi
$(PODS_ROOT)/Headers/Public/ReactCommon
$(PODS_ROOT)/Headers/Public/React-callinvoker
$(PODS_ROOT)/Headers/Public/React-runtimeexecutor
```

### Module Import Strategy

For consistency, we've standardized our module import approach:

1. Import native modules directly using TurboModuleRegistry when possible
2. Fall back to NativeModules for compatibility
3. Provide utility functions to check module availability 