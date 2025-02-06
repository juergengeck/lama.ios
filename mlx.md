# MLX Integration for lama.one (Updated)

This document outlines the current MLX integration strategy for lama.one. We use a dedicated native module (one.lama.mlx) that provides MLX acceleration on Apple Silicon devices through a TurboModule interface.

## Current Status

⚠️ **IMPORTANT**: The module has critical issues with TurboModule registration in bridgeless (NOBRIDGE) mode:

1. **TurboModule Registration Failure**
   ```typescript
   // Current TurboModuleRegistry only shows:
   Available TurboModules: ["get", "getEnforcing"]
   OneLamaMlx module found: false
   OneLamaMlx module details: null
   ```

2. **Module Structure**
   ```
   one.lama.mlx/
   ├── ios/
   │   ├── OneLamaMlx.podspec       # Module configuration
   │   ├── OneLamaMlx.swift         # Swift implementation
   │   ├── OneLamaMlx.h             # Objective-C header
   │   ├── OneLamaMlx.m             # TurboModule bridge
   │   ├── OneLamaMlxSpec.mm        # TurboModule spec
   │   ├── RCTOneLamaMlxSpec.h      # TurboModule header
   │   ├── OneLamaMlx-Bridging-Header.h  # Swift bridging
   │   └── module.modulemap         # Module map for bridging
   ├── src/                         # TypeScript definitions
   └── package.json                 # Module metadata
   ```

3. **Key Components**

   a. **Swift Module (OneLamaMlx.swift)**
   ```swift
   @objc(OneLamaMlx)
   public class OneLamaMlx: NSObject {
     // Implementation
   }
   ```

   b. **Module Map (module.modulemap)**
   ```
   module OneLamaMlx {
       header "OneLamaMlx-Swift.h"
       requires objc
       export *
   }
   ```

   c. **Podspec Configuration (OneLamaMlx.podspec)**
   ```ruby
   s.pod_target_xcconfig = {
     'DEFINES_MODULE' => 'YES',
     'SWIFT_OBJC_BRIDGING_HEADER' => 'OneLamaMlx-Bridging-Header.h',
     'SWIFT_OBJC_INTERFACE_HEADER_NAME' => 'OneLamaMlx-Swift.h',
     'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
     'CLANG_ENABLE_MODULES' => 'YES',
     'OTHER_CPLUSPLUSFLAGS' => '-DRCT_NEW_ARCH_ENABLED=1',
     'SWIFT_INSTALL_OBJC_HEADER' => 'YES',
     'SWIFT_PRECOMPILE_BRIDGING_HEADER' => 'YES',
     'MODULEMAP_FILE' => '${PODS_TARGET_SRCROOT}/module.modulemap'
   }
   ```

4. **Required Dependencies**
   ```ruby
   s.dependency 'React-Core'
   
   # TurboModule dependencies
   s.dependency "React-Codegen"
   s.dependency "RCT-Folly"
   s.dependency "RCTRequired"
   s.dependency "RCTTypeSafety"
   s.dependency "ReactCommon/turbomodule/core"
   
   # Bridgeless mode dependencies
   s.dependency "React-callinvoker"
   s.dependency "React-perflogger"
   s.dependency "React-runtimeexecutor"
   s.dependency "React-RCTFabric"
   ```

## Architecture

### Core Components

1. **Native Module**: `OneLamaMlx`
   - TurboModule implementation
   - Swift/Objective-C bridging
   - MLX acceleration support

2. **Bridging Layer**
   - Generated `OneLamaMlx-Swift.h` header
   - Module map for Swift/Objective-C interop
   - TurboModule spec implementation

### Implementation Details

1. **TurboModule Registration**
   ```objc
   // OneLamaMlx.m
   @interface OneLamaMlx () <OneLamaMlxSpec>
   @property (nonatomic, strong) OneLamaMlx *swiftModule;
   @end

   @implementation OneLamaMlx
   RCT_EXPORT_MODULE()

   - (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
     return std::make_shared<facebook::react::OneLamaMlxSpecJSI>(params.runtime, self);
   }
   @end
   ```

2. **Swift Implementation**
   ```swift
   // OneLamaMlx.swift
   @objc(OneLamaMlx)
   public class OneLamaMlx: NSObject {
     @objc
     public static func moduleName() -> String {
       return "OneLamaMlx"
     }
     
     @objc(loadModel:resolver:rejecter:)
     public func loadModel(_ config: [String: Any], 
                          resolver: @escaping RCTPromiseResolveBlock,
                          rejecter: @escaping RCTPromiseRejectBlock) {
       // Implementation
     }
   }
   ```

## Build Process

1. **Clean Build**
   ```bash
   cd ios
   pod deintegrate
   rm -rf Pods
   rm -rf build
   pod install
   cd ..
   ```

2. **Rebuild App**
   ```bash
   npx expo prebuild --clean
   ```

## Known Limitations

1. **Device Requirements**
   - MLX acceleration only on Apple Silicon
   - iOS Simulator not supported
   - Minimum iOS 16.0 required

2. **Build System**
   - TurboModule registration complexity
   - Swift/Objective-C bridging requirements
   - New Architecture dependencies

3. **Runtime**
   - Bridgeless mode requirements
   - Memory management constraints
   - MLX framework dependencies

## Future Improvements

1. **Build System**
   - Simplified TurboModule registration
   - Automated dependency management
   - Better error reporting

2. **Runtime**
   - Improved module discovery
   - Better error handling
   - Performance monitoring

3. **Development**
   - Enhanced debugging tools
   - Better build scripts
   - Documentation improvements

This integration provides efficient local inference on Apple Silicon devices while maintaining compatibility with the broader lama.one architecture. The strict requirements (iOS 16.0+, Apple Silicon) are balanced against the performance benefits of MLX acceleration. 