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

2. **Root Causes**
   - Module not properly registered in TurboModuleRegistry
   - Swift bridging initialization failing
   - Missing proper module exports in bridgeless mode

3. **Required Changes**
   ```objc
   // OneLamaMlx.m needs proper bridgeless registration
   #ifdef RCT_NEW_ARCH_ENABLED
   - (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
       (const facebook::react::ObjCTurboModule::InitParams &)params {
     return std::make_shared<facebook::react::OneLamaMlxSpecJSI>(params.runtime);
   }
   #endif
   ```

4. **Build Configuration**
   ```ruby
   # OneLamaMlx.podspec
   s.pod_target_xcconfig = {
     'DEFINES_MODULE' => 'YES',
     'SWIFT_OBJC_INTERFACE_HEADER_NAME' => 'OneLamaMlx-Swift.h',
     'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17'
   }
   
   if ENV['RCT_NEW_ARCH_ENABLED'] == '1' then
     s.compiler_flags = folly_compiler_flags + " -DRCT_NEW_ARCH_ENABLED=1"
     s.dependency "React-RCTFabric"
     s.dependency "React-Codegen"
     s.dependency "RCT-Folly"
     s.dependency "RCTRequired"
     s.dependency "RCTTypeSafety"
     s.dependency "ReactCommon/turbomodule/core"
   end
   ```

5. **Build Process**
   ```bash
   cd ios
   pod deintegrate
   rm -rf Pods
   rm -rf build
   pod install
   cd ..
   ```

## Architecture

### Core Components

1. **Native Module**: `one.lama.mlx`
   - TurboModule implementation
   - Swift/Objective-C bridging
   - MLX acceleration support

2. **Module Structure**
   ```
   one.lama.mlx/
   ├── ios/
   │   ├── OneLamaMlx.podspec       # Module configuration
   │   ├── OneLamaMlxModule.swift   # Swift implementation
   │   ├── OneLamaMlx.h            # Objective-C header
   │   ├── OneLamaMlx.m            # TurboModule bridge
   │   ├── OneLamaMlxSpec.mm       # TurboModule spec
   │   ├── RCTOneLamaMlxSpec.h     # TurboModule header
   │   └── OneLamaMlx-Bridging-Header.h  # Swift bridging
   ├── src/                        # TypeScript definitions
   └── package.json                # Module metadata
   ```

### Implementation Details

1. **TurboModule Registration**
   ```objc
   // OneLamaMlx.m
   @interface OneLamaMlx () <OneLamaMlxSpec>
   @property (nonatomic, strong) OneLamaMlxModule *swiftModule;
   @end

   @implementation OneLamaMlx
   RCT_EXPORT_MODULE()

   + (void)load {
     NSLog(@"[OneLamaMlx] Module load called");
   }

   - (instancetype)init {
     NSLog(@"[OneLamaMlx] init called");
     self = [super init];
     if (self) {
       _swiftModule = [[OneLamaMlxModule alloc] init];
       NSLog(@"[OneLamaMlx] Swift module created: %@", _swiftModule ? @"YES" : @"NO");
     }
     return self;
   }

   + (NSString *)moduleName {
     NSLog(@"[OneLamaMlx] moduleName called");
     return @"OneLamaMlx";
   }
   @end
   ```

2. **Swift Implementation**
   ```swift
   // OneLamaMlxModule.swift
   @objc(OneLamaMlxModule)
   public class OneLamaMlxModule: NSObject {
     private var model: MLXModel?
     private var tokenizer: MLXTokenizer?
     
     public override init() {
       super.init()
       NSLog("[OneLamaMlxModule] Swift module initialized")
     }
     
     @objc
     public static func requiresMainQueueSetup() -> Bool {
       NSLog("[OneLamaMlxModule] requiresMainQueueSetup called")
       return false
     }
   }
   ```

## Debugging Guide

1. **Module Registration Checks**
   ```typescript
   // Add these logs in LamaOneModel.ts
   console.log('[LamaOneModel] Attempting to get OneLamaMlx module');
   const OneLamaMlx = TurboModuleRegistry.get('OneLamaMlx');
   console.log('[LamaOneModel] OneLamaMlx module found:', !!OneLamaMlx);
   console.log('[LamaOneModel] OneLamaMlx module details:', 
     OneLamaMlx ? Object.keys(OneLamaMlx) : 'null');
   console.log('[LamaOneModel] Available TurboModules:', 
     Object.keys(TurboModuleRegistry));
   ```

2. **Native Module Logs**
   ```objc
   // Add to OneLamaMlx.m
   #ifdef RCT_NEW_ARCH_ENABLED
   NSLog(@"[OneLamaMlx] New arch enabled");
   #else
   NSLog(@"[OneLamaMlx] Legacy mode");
   #endif
   ```

3. **Build Verification**
   - Check Podfile.properties.json for RCT_NEW_ARCH_ENABLED
   - Verify OneLamaMlx.podspec dependencies
   - Check bridging header imports
   - Monitor module initialization logs

4. **Common Issues**
   - Module not found in TurboModuleRegistry
   - Swift module initialization failure
   - Missing TurboModule dependencies
   - Bridging header problems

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