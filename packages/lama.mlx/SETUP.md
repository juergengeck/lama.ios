# lama.mlx Self-Contained Framework Setup

This module is a **self-contained iOS framework** with its own Xcode project that manages MLX Swift Package dependencies and build settings independently.

## Architecture

```
packages/lama.mlx/
├── ios/
│   ├── LamaMlx.xcodeproj/        # ✨ Standalone framework project
│   ├── LamaMlx/                   # Framework sources
│   │   ├── MLXBridgeModule.swift
│   │   ├── LLMEvaluator.swift
│   │   ├── MLXBridgeModule.m
│   │   ├── LamaMlx.h             # Umbrella header
│   │   └── Info.plist
│   ├── Scripts/                   # Build and setup scripts
│   │   ├── create-xcode-project.sh
│   │   ├── add-mlx-dependencies.sh
│   │   └── build.sh
│   └── build/                     # Build artifacts
├── lama-mlx.podspec               # CocoaPods integration
└── package.json
```

## Quick Start (Automated)

The Xcode project is already created. You just need to add MLX dependencies:

```bash
cd packages/lama.mlx/ios

# 1. Open the project in Xcode
open LamaMlx.xcodeproj

# 2. Follow the instructions from this script:
./Scripts/add-mlx-dependencies.sh

# 3. Build the framework independently (optional)
./Scripts/build.sh
```

## Detailed Setup

### 1. Xcode Project (Already Created ✅)

The framework project at `ios/LamaMlx.xcodeproj` is pre-configured with:
- Framework target with Swift 5.9
- All source files (MLXBridgeModule, LLMEvaluator)
- Correct build settings for React Native integration
- Shared scheme for building

### 2. Add MLX Swift Package Dependencies

**In Xcode:**

1. Open `packages/lama.mlx/ios/LamaMlx.xcodeproj`

2. Select the **LamaMlx** project in the navigator

3. Select the **LamaMlx** target

4. Go to **Package Dependencies** tab

5. Click **+** and add:

   **Package 1: MLX Swift**
   - URL: `https://github.com/ml-explore/mlx-swift`
   - Dependency Rule: Branch → `main`
   - Add to Target: LamaMlx
   - Select libraries:
     - ✅ MLX
     - ✅ MLXNN
     - ✅ MLXOptimizers
     - ✅ MLXFFT
     - ✅ MLXRandom

   **Package 2: MLX Swift Examples**
   - URL: `https://github.com/ml-explore/mlx-swift-examples`
   - Dependency Rule: Branch → `main`
   - Add to Target: LamaMlx
   - Select libraries:
     - ✅ MLXLLM
     - ✅ MLXLMCommon
     - ✅ Tokenizers

6. Xcode will resolve and download the packages

### 3. Configure React Native Headers (if needed)

The build settings are pre-configured, but verify:

**Build Settings → Search Paths:**
- **Header Search Paths**:
  ```
  $(SRCROOT)/../../../node_modules/react-native/React (recursive)
  $(SRCROOT)/../../../node_modules/react-native/ReactCommon (recursive)
  ```

- **Framework Search Paths**:
  ```
  $(SRCROOT)/../../../node_modules/react-native/React
  ```

### 4. Build the Framework Independently

```bash
cd packages/lama.mlx/ios

# Build for simulator and device
./Scripts/build.sh

# Or manually:
xcodebuild -project LamaMlx.xcodeproj \
  -scheme LamaMlx \
  -sdk iphonesimulator \
  -configuration Release
```

### 5. Integrate with Main App

The podspec at `packages/lama.mlx/lama-mlx.podspec` handles integration.

When you run the main app's build:

```bash
cd ../../..  # Back to lama root
npm run prebuild:clean
```

CocoaPods will:
1. Find the `lama-mlx` podspec
2. Build the LamaMlx framework from source
3. Link it into the main Lama app
4. Make the native module available to React Native

## Build Scripts

### `Scripts/create-xcode-project.sh`
Creates the Xcode project structure (already done).

### `Scripts/add-mlx-dependencies.sh`
Displays instructions for adding MLX SPM dependencies in Xcode.

### `Scripts/build.sh`
Builds the framework for iOS simulator and device, creates XCFramework.

## Testing

```bash
cd ios

# Build for simulator
xcodebuild -project LamaMlx.xcodeproj \
  -scheme LamaMlx \
  -sdk iphonesimulator

# Check the framework was created
ls -la build/Release-iphonesimulator/LamaMlx.framework
```

## Troubleshooting

**"Package resolution failed"**
- Ensure you have internet connection
- Verify MLX Swift repositories are accessible
- Try resolving packages again: File → Packages → Resolve Package Versions

**"React Native headers not found"**
- Ensure main app has run `npm install`
- Check header search paths in build settings
- Verify node_modules/react-native exists

**"Build failed - missing symbols"**
- Ensure all MLX package libraries are added to the target
- Check that MLX packages resolved correctly
- Clean build folder: Product → Clean Build Folder (⇧⌘K)

## Why This Architecture?

This self-contained framework approach gives you:

1. **Independent Build Management** - Framework has its own Xcode project with full control over build settings
2. **SPM Dependency Isolation** - MLX Swift Packages managed within the framework project
3. **Testable Module** - Can build and test the framework independently
4. **Clean Integration** - CocoaPods handles linking to main app
5. **Version Control** - Xcode project settings are tracked in git

## Next Steps

After setup:
1. Build the framework: `./Scripts/build.sh`
2. Integrate with main app: `cd ../../.. && npm run prebuild:clean`
3. Use in JavaScript: `import { MLXModule } from '@lama/mlx'`
