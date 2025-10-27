# MLX JSI/TurboModule Integration Plan

## Current State (OLD BRIDGE)

**Files:**
- `NativeMLX.ts` - TurboModule TypeScript interface (unused)
- `MLXBridgeModule.m` - OLD bridge macros (`RCT_EXTERN_MODULE`)
- `MLXBridgeModule.swift` - Swift implementation
- `LLMEvaluator.swift` - MLX logic

**Problem:** Uses old bridge system, not JSI/TurboModules

## Target Architecture (JSI/TurboModules)

```
JavaScript (JSI)
    ↓
C++ TurboModule (MLXModuleCxx)
    ↓
Objective-C++ Adapter (RCTMLXModule.mm)
    ↓
Swift Implementation (MLXModule.swift)
```

## File Structure

### 1. TypeScript Spec (packages/lama.mlx/src/NativeMLX.ts)
```typescript
export interface Spec extends TurboModule {
  loadModel(modelId: string): Promise<{success: boolean; modelPath?: string}>;
  chat(messages: Array<{[key: string]: string}>, modelId: string, ...): Promise<...>;
  // ... other methods
}
export default TurboModuleRegistry.getEnforcing<Spec>('MLXModule');
```

### 2. Objective-C++ Adapter (packages/lama.mlx/ios/RCTMLXModule.mm)
**Purpose:** Forwards TurboModule calls to Swift
- Implements `getTurboModule()`
- Holds reference to Swift `MLXModule` instance
- Forwards all method calls to Swift
- Handles lifecycle

### 3. Objective-C++ Header (packages/lama.mlx/ios/RCTMLXModule.h)
```objc
#import <React/RCTBridgeModule.h>
#import <ReactCommon/RCTTurboModule.h>

@interface RCTMLXModule : NSObject <RCTBridgeModule, RCTTurboModule>
@end
```

### 4. Swift Implementation (packages/lama.mlx/ios/MLXModule.swift)
**Purpose:** Contains actual MLX logic
- All methods marked `@objc public`
- Inherits from `NSObject`
- Called by Objective-C++ adapter
- Uses `LLMEvaluator.swift` for MLX operations

### 5. Bridging Header (ios/Lama/Lama-Bridging-Header.h)
```objc
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
```

### 6. Podspec (packages/lama.mlx/lama-mlx.podspec)
```ruby
s.source_files = "ios/**/*.{h,m,mm,swift}"

# Swift Package Manager dependencies
if respond_to?(:spm_dependency)
  spm_dependency(s,
    url: 'https://github.com/ml-explore/mlx-swift',
    requirement: {kind: 'upToNextMajorVersion', minimumVersion: '0.23.0'},
    products: ['MLX', 'MLXNN', 'MLXRandom', 'MLXFast', 'MLXOptimizers']
  )
  spm_dependency(s,
    url: 'https://github.com/ml-explore/mlx-swift-examples',
    requirement: {kind: 'branch', branch: 'main'},
    products: ['MLXLLM', 'MLXLMCommon']
  )
  spm_dependency(s,
    url: 'https://github.com/huggingface/swift-transformers',
    requirement: {kind: 'upToNextMajorVersion', minimumVersion: '0.1.15'},
    products: ['Hub', 'Tokenizers', 'Generation']
  )
end
```

### 7. Expo Plugin (plugins/withMLX.js)
- Add SPM packages to main app target via `withXcodeProject`
- Configure bridging header
- Ensure Swift 5.9+ support

## Implementation Steps

### Phase 1: Create Objective-C++ Adapter Layer
1. Create `RCTMLXModule.h` - Header with TurboModule protocol
2. Create `RCTMLXModule.mm` - Implementation
   - Import generated header `<MLXModuleSpec/MLXModuleSpec.h>`
   - Import Swift bridging header `"Lama-Swift.h"`
   - Implement `getTurboModule()` returning C++ TurboModule
   - Hold Swift `MLXModule` instance
   - Forward all methods to Swift

### Phase 2: Update Swift Implementation
1. Rename `MLXBridgeModule.swift` → `MLXModule.swift`
2. Remove `RCTEventEmitter` inheritance (events via C++ layer)
3. Mark all methods `@objc public`
4. Ensure `NSObject` inheritance
5. Keep `LLMEvaluator.swift` as-is

### Phase 3: Update TypeScript
1. Verify `NativeMLX.ts` exports correct interface
2. Ensure `TurboModuleRegistry.getEnforcing<Spec>('MLXModule')`

### Phase 4: Update Podspec
1. Add Swift files to `source_files`
2. Add SPM dependencies via `spm_dependency` helper
3. Configure build settings for Swift 5.9+

### Phase 5: Update Expo Plugin
1. Implement proper SPM package addition to main target
2. Create/configure bridging header
3. Set `SWIFT_OBJC_BRIDGING_HEADER` build setting

### Phase 6: Clean Up
1. Delete old `MLXBridgeModule.m` (OLD bridge)
2. Verify package.json has correct `codegenConfig`
3. Test build and runtime

## Key Differences from UDP Module

**UDP Module:**
- Pure Objective-C++ (no Swift needed)
- No SPM dependencies (only CocoaPods)
- All code in pod

**MLX Module:**
- Swift required (for MLX framework)
- SPM dependencies (MLX from GitHub)
- Objective-C++ adapter in pod + Swift in pod/target
- SPM packages added to main target via Expo plugin

## References

- React Native TurboModule with Swift: https://reactnative.dev/docs/the-new-architecture/turbo-modules-with-swift
- Expo SPM Plugin: https://www.reactnativecrossroads.com/posts/expo-plugin-add-spm-dependency
- UDP Module: `packages/react-native-udp-direct/ios/`

## Status

- [x] Phase 1: Objective-C++ Adapter - COMPLETE (RCTMLXModule.h/.mm created)
- [x] Phase 2: Swift Update - COMPLETE (MLXModule.swift updated, RCTEventEmitter removed)
- [x] Phase 3: TypeScript Update - COMPLETE (NativeMLX.ts verified, codegenConfig confirmed)
- [x] Phase 4: Podspec Update - COMPLETE (source_files updated to ios/**/*.{h,m,mm})
- [x] Phase 5: Expo Plugin Update - COMPLETE (withMLX.js paths corrected)
- [x] Phase 6: Clean Up - COMPLETE (ios/Bridge/ directory removed)
- [ ] Test Build - PENDING
- [ ] Test Runtime - PENDING
