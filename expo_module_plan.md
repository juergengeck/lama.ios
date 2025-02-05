# Expo Module Refactor Plan

This document outlines the plan to refactor our current module (one.lama.ml) into an Expo native module. The goal is to maintain a monorepo that supports both our existing React Native module and the new Expo module with separate build efforts.

## Overview

We aim to create a new Expo module (suggested directory: `one.lama.expo`) that provides the same core functionality as the existing module but is tailored for Expo's managed workflow. This refactor will allow us to take advantage of Expo's tooling and module system, while still leveraging shared code (e.g. from one.core and one.models).

## Goals

- Separate the Expo module's build/configuration from the current React Native/CocoaPods setup.
- Leverage Expo's native module tools (expo-module-scripts, expo-modules-core).
- Share common business logic and types via one.core and one.models.
- Enable independent development, testing, and deployment for the Expo module.

## Plan and Steps

### 1. Project Structure & Setup

- **Create a New Directory**: In the monorepo, create a new directory `one.lama.expo`.
- **Initialize Module Scaffolding**: Use `expo-module-scripts` to scaffold the Expo module structure (similar to other Expo native modules).
- **Setup package.json**: Configure a separate `package.json` for the Expo module, specifying its own dependencies and build scripts.

### 2. Code Migration and Refactoring

- **Extract Shared Code**: Identify common logic and interfaces from one.lama.ml that can be reused. Factor these into shared libraries (likely as dependencies or separate shared modules) to avoid duplication.
- **Port Native Code**: Migrate native iOS (and Android, if needed) code. Use Expo's guidelines to adjust the native module interface (e.g., implement necessary Expo module wrappers for iOS in Swift and for Android in Java/Kotlin).
- **Bridge to JavaScript**: Use Expo's module system to expose native functionality to JavaScript, ensuring that the API remains consistent with the existing model.

### 3. Build and Dependency Management

- **Separate Build Process**: Set up the build tools specific to Expo modules. This may involve different build configurations (e.g., using expo-module-scripts and Gradle for Android) independently from the existing CocoaPods/SPM build.
- **Maintain Dependencies**: Continue using one.core and one.models as dependencies in the monorepo. Ensure the Expo module can reference them without duplicating logic.

### 4. Testing and Integration

- **Unit and Integration Tests**: Develop test suites for the new Expo module. Leverage Jest or Expo's testing tools for JS and native tests.
- **Device Testing**: Validate functionality on both iOS and Android devices/emulators using Expo's tools.

### 5. Documentation and Release

- **Update Documentation**: Document the new module's API, installation instructions, and usage examples. Compare differences between the Expo module and the existing module where relevant.
- **CI/CD Integration**: Update the continuous integration pipeline to build, test, and release both modules as needed while maintaining version consistency.

## Timeline and Responsibilities

- **Phase 1: Setup & Scaffolding** (1-2 weeks)
  - Create `one.lama.expo` directory, set up package.json and initial scaffolding.
  - Initial testing of module build process using expo-module-scripts.

- **Phase 2: Code Migration** (2-4 weeks)
  - Port over shared business logic and native code.
  - Develop bridging code for native Expo module integration.

- **Phase 3: Testing & Integration** (1-2 weeks)
  - Write comprehensive tests and perform device testing.
  - Finalize documentation and update CI/CD configurations.

- **Phase 4: Review & Release** (1 week)
  - Code review, documentation review, and beta release for initial feedback.

## Conclusion

This plan lays out a structured approach to refactoring our current module into an Expo native module while keeping a mono repo strategy. This will allow us to tailor the build process and tooling for Expo's managed workflow, while still reusing and maintaining core functionality across platforms. 