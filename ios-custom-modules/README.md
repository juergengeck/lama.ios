# Custom Modules Structure for UDPModule

This document explains the structure of the custom modules for the UDPModule in the lama project.

## Overview

The UDPModule is split into two parts:
1. The TypeScript interface in `one.core/src/system/UDPModule.ts`
2. The native implementations in the lama project

## Directory Structure

```
lama/
├── ios-custom-modules/           # Custom iOS native code
│   ├── UDPModule/                # iOS UDPModule implementation
│   │   ├── UDPModule.mm          # C++ implementation
│   │   ├── UDPModuleSpec.h       # TurboModule specification
│   │   ├── UDPModulePackage.h    # TurboModule package header
│   │   └── UDPModulePackage.mm   # TurboModule package implementation
│   └── UDPModule.podspec         # Podspec file for iOS
│
├── android-custom-modules/       # Custom Android native code
│   ├── src/main/java/one/refinio/lama/
│   │   ├── UDPModule.kt          # Kotlin implementation
│   │   └── UDPModulePackage.kt   # Package registration
│   ├── build.gradle              # Gradle build file
│   └── settings.gradle           # Gradle settings
│
├── udp-module/                   # JavaScript package
│   ├── src/
│   │   └── index.js              # Re-exports UDPModule from one.core
│   └── package.json              # Package metadata
│
├── udp-module-plugin.js          # Expo config plugin
└── app.config.js                 # Expo config with plugin
```

## How It Works

1. The TypeScript interface in `one.core/src/system/UDPModule.ts` provides the JavaScript API.
2. The native implementations in `ios-custom-modules` and `android-custom-modules` provide the platform-specific code.
3. The Expo config plugin in `udp-module-plugin.js` copies the native code to the right locations during `expo prebuild`.
4. The `app.config.js` file includes the plugin to ensure it runs during prebuild.

## Usage

When you run `expo prebuild`, the plugin will:
1. Copy the iOS files from `ios-custom-modules` to `ios/UDPModule`
2. Update the Podfile to include the UDPModule
3. Copy the Android files from `android-custom-modules` to the appropriate locations

After prebuild, you can build the app with:
```
npm run build:ios
npm run build:android
```

## Maintenance

When updating the UDPModule:
1. Update the TypeScript interface in `one.core/src/system/UDPModule.ts`
2. Update the native implementations in `ios-custom-modules` and `android-custom-modules`
3. Run `expo prebuild` to apply the changes 