# Data Model: Project Configuration Entities

**Feature**: Rename UVC Project Assets to Lama
**Date**: 2025-10-23
**Purpose**: Define the structure and relationships of configuration entities that must be updated during renaming

## Overview

This document describes the configuration "data model" for the React Native/Expo project. While this is not traditional application data (no database), the configuration files form a structured system with relationships and dependencies that must be maintained during renaming.

## Entity Diagram

```
ProjectIdentity
├── PackageConfiguration (package.json)
├── ExpoConfiguration (app.json, app.config.js)
├── iOSConfiguration
│   ├── XcodeProject (*.xcodeproj, *.xcworkspace)
│   ├── InfoPlist (Info.plist)
│   └── PodfileConfig (Podfile)
├── AndroidConfiguration
│   ├── BuildGradle (build.gradle)
│   └── AndroidManifest (AndroidManifest.xml)
├── GitConfiguration (.git/config)
└── AssetCatalog (Images.xcassets, asset files)

Dependencies
├── CoreLibraryDependency (chat.core, lama.core)
└── EmbeddedModuleDependency (llama.rn)
```

## Core Entities

### 1. ProjectIdentity

The top-level identity that unifies all configuration entities.

**Attributes**:
- `projectName`: "lama" (new) vs "uvc" (old)
- `displayName`: "Lama" (user-facing name)
- `bundleIdentifierBase`: "one.lama.app" (iOS/Android)
- `gitRepositoryUrl`: "git@github.com:company/lama.git"

**Rules**:
- Must be consistent across all child configurations
- Changes to ProjectIdentity require cascading updates to all entities
- Display name should match sibling projects (lama.browser, lama.electron)

**Relationships**:
- **owns** PackageConfiguration (1:1)
- **owns** ExpoConfiguration (1:1)
- **owns** iOSConfiguration (1:1)
- **owns** AndroidConfiguration (1:1)
- **owns** GitConfiguration (1:1)
- **owns** AssetCatalog (1:many assets)

---

### 2. PackageConfiguration

Node.js package metadata defined in `package.json`.

**File Location**: `lama/package.json`

**Attributes**:
- `name`: "lama" (package name, used by npm)
- `version`: (unchanged during rename)
- `dependencies`: Map<string, string> (package → version/path)
- `scripts`: Map<string, string> (command → script)

**Rename Operations**:
- Update `name` field from "uvc" to "lama"
- Verify `dependencies` include chat.core, lama.core references
- Check `scripts` for hardcoded "uvc" references in commands

**Validation**:
- Must be valid JSON
- `name` must match Expo configuration app.slug
- `dependencies` must resolve (run `npm install` to verify)

**Relationships**:
- **references** CoreLibraryDependency (many)
- **references** EmbeddedModuleDependency (llama.rn)
- **constrains** ExpoConfiguration (name must match)

---

### 3. ExpoConfiguration

Expo-specific app configuration for React Native builds.

**File Locations**:
- `lama/app.json` (static configuration)
- `lama/app.config.js` (dynamic configuration, takes precedence)

**Attributes**:
- `expo.name`: "Lama" (display name)
- `expo.slug`: "lama" (URL-safe identifier)
- `expo.ios.bundleIdentifier`: "one.lama.app"
- `expo.android.package`: "one.lama.app"
- `expo.scheme`: "lama" (deep linking scheme)

**Rename Operations**:
- Update `expo.name` to "Lama"
- Update `expo.slug` to "lama"
- Update `expo.ios.bundleIdentifier` to "one.lama.app"
- Update `expo.android.package` to "one.lama.app"
- Update `expo.scheme` if it references "uvc"

**Validation**:
- `expo.slug` must match package.json name
- Bundle identifiers must follow reverse-domain notation
- Scheme must be unique (check against other apps)

**Relationships**:
- **extends** PackageConfiguration (slug matches name)
- **configures** iOSConfiguration (provides bundle ID)
- **configures** AndroidConfiguration (provides package name)

---

### 4. iOSConfiguration

iOS-specific native configuration managed by Xcode.

**Composed of**:
- XcodeProject
- InfoPlist
- PodfileConfig

#### 4.1 XcodeProject

Xcode project and workspace files.

**File Locations**:
- `lama/ios/uvcone.xcworkspace/` → rename to `lama.xcworkspace/`
- `lama/ios/uvcone.xcodeproj/` → rename to `lama.xcodeproj/`
- `lama/ios/uvcone/` (target directory) → rename to `lama/`

**Attributes** (in project.pbxproj):
- `PRODUCT_NAME`: "lama"
- `PRODUCT_BUNDLE_IDENTIFIER`: "one.lama.app"
- `TARGETED_DEVICE_FAMILY`: (unchanged)
- Target names: "lama" (main), "lama-tvOS", etc.
- Scheme names: "lama"

**Rename Operations**:
- Rename workspace directory: `uvcone.xcworkspace` → `lama.xcworkspace`
- Rename project directory: `uvcone.xcodeproj` → `lama.xcodeproj`
- Rename target directory: `uvcone/` → `lama/`
- Update `PRODUCT_NAME` in project.pbxproj
- Update `PRODUCT_BUNDLE_IDENTIFIER` in project.pbxproj
- Update target names in project.pbxproj
- Update scheme names (use Xcode IDE)

**Validation**:
- project.pbxproj must be valid property list format
- All file references must resolve (no missing files)
- Xcode can open workspace without errors
- Build succeeds with new configuration

**Relationships**:
- **references** InfoPlist (via INFOPLIST_FILE build setting)
- **references** PodfileConfig (Pods integration)
- **generates** App binary with ProjectIdentity

#### 4.2 InfoPlist

iOS application metadata plist file.

**File Location**: `lama/ios/lama/Info.plist` (after directory rename)

**Attributes**:
- `CFBundleIdentifier`: "one.lama.app"
- `CFBundleDisplayName`: "Lama"
- `CFBundleName`: "lama"
- `CFBundleExecutable`: "lama"

**Rename Operations**:
- Update `CFBundleIdentifier` to "one.lama.app"
- Update `CFBundleDisplayName` to "Lama"
- Update `CFBundleName` to "lama"
- Update `CFBundleExecutable` to "lama"

**Validation**:
- Must be valid plist format (use `plutil -lint`)
- Bundle identifier must match Xcode project setting
- Display name must match user expectation

**Relationships**:
- **referenced by** XcodeProject (INFOPLIST_FILE setting)
- **overrides** ExpoConfiguration (native config takes precedence)

#### 4.3 PodfileConfig

CocoaPods dependency configuration for iOS.

**File Location**: `lama/ios/Podfile`

**Attributes**:
- `target` names: "lama", "lama-tvOS", etc.
- Pod dependencies: (unchanged)

**Rename Operations**:
- Update target names from "uvcone" to "lama"
- Verify pod integration after rename

**Validation**:
- Run `pod install` successfully
- Generated Pods.xcodeproj integrates with main project
- Native modules (llama.rn, react-native modules) link correctly

**Relationships**:
- **referenced by** XcodeProject (via workspace)
- **integrates** EmbeddedModuleDependency (llama.rn)

---

### 5. AndroidConfiguration

Android-specific native configuration.

**Composed of**:
- BuildGradle
- AndroidManifest

#### 5.1 BuildGradle

Gradle build configuration for Android app.

**File Location**: `lama/android/app/build.gradle`

**Attributes**:
- `applicationId`: "one.lama.app"
- `versionCode`, `versionName`: (unchanged)
- `namespace`: "one.lama.app"

**Rename Operations**:
- Update `applicationId` to "one.lama.app"
- Update `namespace` to "one.lama.app" (if present)

**Validation**:
- Gradle sync succeeds
- Build generates APK/AAB with correct package name

**Relationships**:
- **references** AndroidManifest (package name must match)
- **configures** Android app build

#### 5.2 AndroidManifest

Android application manifest.

**File Location**: `lama/android/app/src/main/AndroidManifest.xml`

**Attributes**:
- `package`: "one.lama.app"
- `android:label`: "@string/app_name" (references strings.xml)

**Rename Operations**:
- Update `package` attribute to "one.lama.app"
- Update `strings.xml` app_name value to "Lama"

**Validation**:
- Must be valid XML
- Package name must match build.gradle applicationId
- App label resolves from strings.xml

**Relationships**:
- **referenced by** BuildGradle (package coordination)
- **uses** strings.xml resource (app_name)

---

### 6. GitConfiguration

Git repository configuration.

**File Location**: `lama/.git/config`

**Attributes**:
- `remote.origin.url`: "git@github.com:company/lama.git"
- `remote.origin.fetch`: (unchanged)
- `branch.*.remote`: (unchanged)

**Rename Operations**:
- Update `remote.origin.url` to lama repository
- Consider updating other remotes (upstream, etc.)

**Validation**:
- `git remote -v` shows correct URLs
- `git fetch` connects successfully
- Push/pull operations work

**Relationships**:
- **independent** of other configurations (purely version control)
- **documents** ProjectIdentity (repository URL)

---

### 7. AssetCatalog

Collection of visual assets with potential name dependencies.

**File Locations**:
- `lama/ios/lama/Images.xcassets/` (iOS asset catalog)
- `lama/android/app/src/main/res/` (Android resources)
- Any standalone image files in project

**Attributes (per asset)**:
- `filename`: e.g., "uvc-logo.png" → "lama-logo.png"
- `assetType`: icon, image, color, etc.
- `platform`: iOS, Android, or both
- `references`: Code references using filename

**Rename Operations**:
- Identify assets with "uvc" in filename
- Rename files while preserving directory structure
- Update asset catalog Contents.json (iOS)
- Update code references (if using `require('./uvc-logo.png')`)

**Validation**:
- Asset catalog builds without errors (iOS)
- Resources compile successfully (Android)
- Runtime asset loading works (no missing files)

**Relationships**:
- **referenced by** XcodeProject (asset catalog in build phases)
- **referenced by** AndroidManifest/resources (Android res/)
- **may be referenced by** application code (require/import statements)

---

## Dependency Entities

### 8. CoreLibraryDependency

External dependencies on sibling monorepo packages.

**Packages**:
- `chat.core` - Chat functionality library
- `lama.core` - Core business logic library

**Attributes**:
- `packageName`: "chat.core" or "lama.core"
- `resolutionMethod`: "file:../chat.core" or "workspace:*"
- `version`: Semantic version or "*" for workspace

**Integration Points**:
- Referenced in package.json `dependencies`
- Resolved by npm/yarn to node_modules/ (symlinks or copies)
- Imported in application code: `import { feature } from 'chat.core'`

**Rename Impact**:
- Package.json dependencies should already be correct (no rename needed)
- Verify imports resolve after `npm install`
- Test functionality that depends on these libraries

**Validation**:
- `npm install` completes without errors
- `node_modules/` contains chat.core and lama.core
- Application code importing from these packages builds successfully
- Runtime features using these libraries work correctly

**Relationships**:
- **referenced by** PackageConfiguration (dependencies field)
- **provides** functionality to application code

---

### 9. EmbeddedModuleDependency

Native module embedded within the project.

**Module**: `llama.rn` - Local LLM processing native module

**Attributes**:
- `modulePath`: "file:./llama.rn" (embedded in lama/)
- `moduleType`: "native" (requires native build integration)
- `platform`: iOS + Android

**Integration Points**:
- Referenced in package.json: `"llama.rn": "file:./llama.rn"`
- Native code integrated via Podfile (iOS) and build.gradle (Android)
- JavaScript imports: `import { runLLM } from 'llama.rn'`

**Rename Impact**:
- Embedded module path unchanged (relative path)
- Native linking unaffected by parent project rename
- Verify native module still builds and links after iOS/Android renaming

**Validation**:
- `npm install` creates llama.rn symlink in node_modules
- iOS build includes llama.rn native code (check Pods)
- Android build includes llama.rn native code (check build.gradle)
- LLM functionality works at runtime

**Relationships**:
- **embedded in** ProjectIdentity (subdirectory)
- **referenced by** PackageConfiguration (file: dependency)
- **integrated by** iOSConfiguration (Podfile)
- **integrated by** AndroidConfiguration (build.gradle)

---

## State Transitions

### Rename Process State Machine

```
[Initial State: UVC Project]
    ↓
[Scan & Discovery] ← Generate change manifest
    ↓
[Package Rename] ← Update package.json, app.json
    ↓
[iOS Rename] ← Xcode projects, Info.plist, Podfile
    ↓
[Android Rename] ← build.gradle, AndroidManifest
    ↓
[Git Update] ← Remote URLs
    ↓
[Asset Rename] ← Image files with UVC in name
    ↓
[Dependency Verification] ← Test core library integration
    ↓
[Build Verification] ← Test iOS/Android builds
    ↓
[Final State: Lama.app Project]
```

### Validation State

Each entity has validation requirements:

```
Entity → [Not Validated] → [Validated] → [Build Tested] → [Runtime Tested]
```

- **Not Validated**: Initial state after rename
- **Validated**: File format/syntax correct, references resolve
- **Build Tested**: Project builds successfully with entity changes
- **Runtime Tested**: App runs correctly with entity changes

---

## Consistency Rules

### Cross-Entity Consistency

1. **Name Consistency**:
   - PackageConfiguration.name == ExpoConfiguration.expo.slug == "lama"

2. **Bundle ID Consistency**:
   - ExpoConfiguration.expo.ios.bundleIdentifier == InfoPlist.CFBundleIdentifier == XcodeProject.PRODUCT_BUNDLE_IDENTIFIER == "one.lama.app"

3. **Display Name Consistency**:
   - ExpoConfiguration.expo.name == InfoPlist.CFBundleDisplayName == "Lama"

4. **Target Name Consistency** (iOS):
   - XcodeProject.target.name == PodfileConfig.target == InfoPlist.CFBundleExecutable == "lama"

5. **Package Name Consistency** (Android):
   - ExpoConfiguration.expo.android.package == BuildGradle.applicationId == AndroidManifest.package == "one.lama.app"

### Dependency Resolution Rules

1. **Core Libraries Must Resolve**:
   - package.json references chat.core and lama.core
   - `npm install` creates node_modules entries
   - Imports resolve at build time

2. **Embedded Module Must Link**:
   - llama.rn must be in package.json dependencies
   - Native code must integrate (Podfile for iOS, build.gradle for Android)
   - Module must be accessible at runtime

### File System Consistency

1. **Directory Names Match Configuration**:
   - ios/lama/ directory name matches XcodeProject target name
   - Workspace/project names match app identity

2. **Asset References Resolve**:
   - All asset filenames referenced in code exist
   - Asset catalog Contents.json references valid files
   - Android res/ structure follows conventions

---

## Change Impact Analysis

### High-Impact Changes (Breaks build if incorrect)

- XcodeProject.PRODUCT_BUNDLE_IDENTIFIER
- InfoPlist.CFBundleIdentifier
- BuildGradle.applicationId
- PackageConfiguration.dependencies (core libraries)

### Medium-Impact Changes (Breaks user experience)

- InfoPlist.CFBundleDisplayName (app name on home screen)
- AndroidManifest app_name (app name in Android)
- AssetCatalog filenames (if referenced in code)

### Low-Impact Changes (Internal/developer-facing)

- GitConfiguration.remote.origin.url
- XcodeProject target names (if no external references)
- PackageConfiguration.name (if no published package)

---

## Conclusion

This data model provides a structured view of the configuration entities that must be coordinated during the rename operation. Key takeaways:

1. **Hierarchical structure** with ProjectIdentity at the root
2. **Cross-entity dependencies** require coordinated updates
3. **Validation rules** at multiple levels (file format, references, build, runtime)
4. **State transitions** from initial rename through final verification
5. **Consistency constraints** must be maintained across all entities

This model will inform the contract schemas (Phase 1) and task breakdown (Phase 2).
