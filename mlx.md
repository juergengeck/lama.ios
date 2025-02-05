# MLX Integration Analysis (Updated for Expo Module Refactor)

This document outlines the updated MLX integration strategy. Previously, our integration was built into a React Native module (one.lama.ml) using CocoaPods and Swift Package Manager for MLX integration. We are now refactoring the module into an Expo native module to better align with Expo's managed workflow.

## Updated Approach: Expo Native Module

In this new approach, our native module will:

- **Leverage Expo's Module Tools**: We will use expo-module-scripts and ExpoModulesCore, removing React Native dependencies and bridging code.
- **Adopt a New Module Interface**: The native module will be renamed (the exported module remains as OneLamaML) and will follow Expo's module export conventions.
- **Maintain MLX Integration**: Our MLX functionality (e.g., using MLX and MLXModelRunner) remains available, with dependencies managed via Swift Package Manager. The MLX dependency from GitHub continues to be used via a Podfile override.

## New Project Structure

The monorepo will now include:

```
one.lama.ml/          # Legacy React Native module (to be refactored or decommissioned)
one.lama.ml/         # New module folder containing podspec and native code (Expo module refactor)
node_modules/@refinio/one.core
node_modules/@refinio/one.models
```

Key changes in the Expo module:

- **Podspec Updates**: The podspec now uses ExpoModulesCore instead of React Native dependencies and has been updated to reflect the module name (one.lama.ml).
- **Source Code Refactoring**: Native code is refactored to remove dependencies on the React Native bridge; it now subclasses from Expo's modules and exposes methods using Expo's pattern.
- **Build Configuration**: A separate build process is established for the Expo module, utilizing expo-module-scripts for iOS and native Gradle for Android if required. The mlx-swift dependency is managed via a Podfile override.

## App-Level Integration Steps

To integrate the one.lama.ml module into your Expo app, follow these steps:

1. **Install the Module**
   - Add the one.lama.ml module as a dependency in your app's package.json (e.g., via npm or yarn).

2. **Configure Expo for Autolinking**
   - Ensure that your app's configuration (app.json or app.config.js) is set up to autolink native modules. In many cases no additional configuration is required, but if custom options are needed, add a plugins section:
   
   ```json
   {
     "plugins": [
       "one.lama.ml"
     ]
   }
   ```

3. **Regenerate Native Projects**
   - Run the Expo prebuild command to regenerate native iOS and Android projects:
     
     ```bash
     npx expo prebuild --clean
     ```

4. **Apply Podfile Overrides (for mlx-swift)**
   - Since the mlx-swift dependency is not included in the podspec, override it in your app's ios/Podfile by adding:
     
     ```ruby
     pod 'mlx-swift', :git => 'https://github.com/ml-explore/mlx-swift.git', :tag => 'v0.1.0'
     ```

5. **Install Pods**
   - Navigate to the ios directory of your Expo project and run:
     
     ```bash
     npx pod-install
     ```

6. **Build and Run the App**
   - Use Expo CLI commands to build and run your app on iOS or Android:
     
     ```bash
     expo run:ios
     ```
     or
     ```bash
     expo run:android
     ```

These steps will ensure that your Expo app correctly integrates the one.lama.ml module and its native dependencies. Further testing and validation are recommended to verify that all functionality (including MLX integration) works as expected.

## Benefits and Trade-offs

### Benefits

- **Ecosystem Integration**: Tighter integration with Expo's tools and managed workflow, streamlining development and deployment.
- **Unified Codebase**: With a monorepo strategy, shared business logic from one.core and one.models can be leveraged across modules.
- **Improved Build Process**: A dedicated build configuration for Expo minimizes unnecessary complexity from React Native-specific setups.

### Trade-offs

- **Migration Effort**: Significant refactoring is required to remove React Native dependencies and to adapt code for Expo's module system.
- **Learning Curve**: The team will need to adapt to ExpoModulesCore and expo-module-scripts, which may differ from the current React Native tooling.
- **Feature Parity**: Ensuring that the new modules maintain feature parity with the legacy system during and after migration.

## Next Steps

1. **Refactor Native Code**: Rename and adapt OneLamaML.swift to ExpoLamaMLModule.swift, removing React Native bridging code.
2. **Update Podspec**: Adjust the podspec to rely on ExpoModulesCore and update source file paths.
3. **Establish New Build Pipeline**: Set up expo-module-scripts for the Expo module build and testing process.
4. **Testing & Validation**: Perform thorough unit, integration, and device testing to verify that MLX integration remains robust.

This updated MLX integration strategy reflects our commitment to modernizing the native module for the Expo ecosystem. Further documentation will be provided as the refactor proceeds. 