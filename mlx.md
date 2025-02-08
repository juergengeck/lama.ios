# MLX Integration for lama.one

This document outlines the MLX integration strategy for lama.one. We use a dedicated native module (one.lama.mlx) that provides MLX acceleration on Apple Silicon devices through a minimal React Native bridge.

⚠️ **IMPORTANT NOTES** ⚠️
- MLX is managed through Swift Package Manager (SPM) in the Xcode project
- DO NOT attempt to manage MLX through CocoaPods
- Minimum iOS version requirement is 16.0
- Only supported on physical devices with Apple Silicon
- iOS Simulator is NOT supported

## Module Structure

```
one.lama.mlx/              # MLX integration package
├── ios/
│   ├── OneLamaMlx.podspec # Module configuration (minimal)
│   ├── OneLamaMlx.swift   # Swift implementation
│   ├── OneLamaMlx.h       # Objective-C header
│   └── project.yml        # Project configuration with MLX SPM
├── src/                   # TypeScript definitions
└── package.json           # Module metadata
```

## Key Design Points

1. **Clean Separation**
   - MLX is managed by SPM, configured in project.yml
   - React Native bridge uses minimal CocoaPods setup
   - No mixing of dependency management

2. **Minimal Bridge**
   - Only React-Core is needed for the bridge
   - Basic RCTBridgeModule interface
   - Promise-based async methods

3. **MLX Configuration**
   ```yaml
   # project.yml
   packages:
     MLX:
       url: https://github.com/ml-explore/mlx-swift.git
       from: 0.10.0
   ```

4. **Bridge Configuration**
   ```ruby
   # Podfile - Minimal setup
   platform :ios, '16.0'
   target 'OneLamaMlx' do
     pod 'React-Core'
   end
   ```

## Implementation

### 1. Swift Module (OneLamaMlx.swift)
```swift
@objc(OneLamaMlx)
class OneLamaMlx: NSObject {
    private var model: LamaModel?
    
    // Core functionality
    func loadModel(_ config: MLXModelConfig) -> Promise<Bool>
    func generate(prompt: String) -> Promise<MLXInferenceResult>
    func cleanup() -> Promise<Void>
    func getMemoryStats() -> Promise<MemoryStats>
}
```

### 2. Bridge Interface (OneLamaMlx.h)
```objc
#import <React/RCTBridgeModule.h>

@interface OneLamaMlx : NSObject <RCTBridgeModule>
- (void)loadModel:(NSDictionary *)config
         resolver:(RCTPromiseResolveBlock)resolve
         rejecter:(RCTPromiseRejectBlock)reject;
// ... other methods
@end
```

## Build Process

1. Clean build:
```bash
cd ios
rm -rf Pods Podfile.lock
pod install
cd ..
```

2. Rebuild app:
```bash
npx expo prebuild --clean
```

## Best Practices

1. **Keep Dependencies Clean**
   - MLX through SPM only
   - Minimal React Native bridge
   - No unnecessary dependencies

2. **Memory Management**
   - Use cleanup() to release resources
   - Monitor memory with getMemoryStats()
   - Handle memory pressure events

3. **Error Handling**
   - Clear error messages
   - Handle initialization failures
   - Check device compatibility

## Debugging Tips

1. Check MLX availability:
```swift
if MLX.isAvailable {
    // MLX operations
} else {
    // Fallback or error
}
```

2. Monitor memory usage:
```swift
let stats = MLX.memoryStats()
print("GPU Memory: \(stats.gpuMemory)")
print("Peak Memory: \(stats.peakMemory)")
```

This integration provides efficient local inference on Apple Silicon devices while maintaining a clean separation between MLX and React Native bridge functionality. The strict requirements (iOS 16.0+, Apple Silicon) are balanced against the performance benefits of MLX acceleration. 