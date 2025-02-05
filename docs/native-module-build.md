# Native Module Build Guide

## Prerequisites

### Development Environment
```bash
# Required versions
node -v  # >= 18.0.0
ruby -v  # >= 2.7.0
pod --version  # >= 1.11.3
xcodebuild -version  # >= 15.0.0

# Global dependencies
npm install -g expo-cli
npm install -g pod-install
npm install -g typescript
```

### Xcode Configuration
1. Open Xcode → Preferences → Locations
   - Set Command Line Tools version
2. Install iOS 17.0+ Simulator
3. Enable Developer Mode on device

### System Dependencies
```bash
# Install Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install dependencies
brew install cmake
brew install ninja
```

## Project Setup

### 1. Module Structure
```bash
one.lama.mlx/
├── ios/
│   ├── OneLamaMlx.podspec
│   ├── OneLamaMlxModule.swift
│   ├── OneLamaMlx.m
│   └── Package.swift  # SPM configuration for MLX
├── src/
│   └── MLXBridge.ts
├── package.json
└── tsconfig.json
```

### 2. Swift Package Manager Configuration
```swift
// Package.swift
// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "OneLamaMlx",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "OneLamaMlx",
            targets: ["OneLamaMlx"]),
    ],
    dependencies: [
        .package(url: "https://github.com/ml-explore/mlx-swift", from: "0.0.8")
    ],
    targets: [
        .target(
            name: "OneLamaMlx",
            dependencies: [
                .product(name: "MLX", package: "mlx-swift"),
                .product(name: "MLXRandom", package: "mlx-swift")
            ]),
    ]
)
```

### 3. Podspec Configuration
```ruby
# ios/OneLamaMlx.podspec
require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'OneLamaMlx'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platforms      = {
    :ios => '17.0'
  }
  s.swift_version  = '5.4'
  s.source         = { git: 'https://github.com/juergengeck/one-lama-mlx' }
  s.static_framework = true

  s.source_files = "*.{h,m,mm,swift}"

  # Dependencies
  s.dependency 'React-Core'
  # Note: MLX and MLXRandom are managed via Swift Package Manager
  # See Package.swift for the actual dependencies

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
```

### 4. TypeScript Bridge
```typescript
// src/MLXBridge.ts
import { NativeModules, NativeEventEmitter } from 'react-native';

interface OneLamaMlxInterface {
  loadModel(config: {
    modelPath: string;
    tokenizer?: string;
    maxTokens?: number;
    temperature?: number;
  }): Promise<boolean>;

  generate(prompt: string): Promise<{
    text: string;
    timeTaken: number;
  }>;

  isModelLoaded(): Promise<boolean>;
  getModelMetadata(): Promise<any>;
  isGGUFFile(path: string): Promise<boolean>;
  getGGUFInfo(path: string): Promise<any>;
  getGGUFDirectory(): Promise<string>;

  // Required by NativeEventEmitter
  addListener(eventType: string): void;
  removeListeners(count: number): void;
}

const { OneLamaMlx } = NativeModules;
export const OneLamaMlxEvents = new NativeEventEmitter(OneLamaMlx);
export default OneLamaMlx as OneLamaMlxInterface;
```

## Building and Running

1. Install dependencies:
```bash
npm install
cd ios && pod install && cd ..
```

2. Build the project:
```bash
npm run build:ios
```

3. Run the app:
```bash
npm run ios
```

## Notes
- MLX is managed via Swift Package Manager (SPM) instead of CocoaPods
- Requires iOS 17.0+ for MLX compatibility
- Uses Swift for native implementation instead of Objective-C
- Supports GGUF model format for LLaMA models

## Integration Tests

### 1. Test Setup
```typescript
// jest/setup.js
import { NativeModules } from 'react-native';

NativeModules.ExpoFullmoon = {
  initialize: jest.fn(),
  generate: jest.fn(),
  stopGeneration: jest.fn(),
  cleanup: jest.fn(),
};
```

### 2. Module Tests
```typescript
// __tests__/ExpoFullmoon-test.ts
import ExpoFullmoon from '../src';

describe('ExpoFullmoon', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes correctly', async () => {
    const module = new ExpoFullmoon();
    await module.initialize({
      modelPath: '/path/to/model',
      nGpuLayers: 1,
    });
    expect(NativeModules.ExpoFullmoon.initialize).toHaveBeenCalled();
  });
});
```

## Error Handling

### 1. Error Types
```typescript
// src/types.ts
export enum FullmoonErrorCode {
  INITIALIZATION_FAILED = 'initialization_failed',
  MODEL_LOAD_FAILED = 'model_load_failed',
  GENERATION_FAILED = 'generation_failed',
  INVALID_INPUT = 'invalid_input',
  OUT_OF_MEMORY = 'out_of_memory',
}

export class FullmoonError extends Error {
  code: FullmoonErrorCode;
  details?: any;

  constructor(code: FullmoonErrorCode, message: string, details?: any) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
```

### 2. Native Error Handling
```objc
// ios/ExpoFullmoonModule.mm
- (void)handleError:(NSError *)error
           reject:(EXPromiseRejectBlock)reject {
  NSString *code = @"unknown_error";
  NSString *message = error.localizedDescription;
  
  if ([error.domain isEqualToString:MLXErrorDomain]) {
    switch (error.code) {
      case MLXErrorCodeModelLoad:
        code = @"model_load_failed";
        break;
      case MLXErrorCodeOutOfMemory:
        code = @"out_of_memory";
        break;
      // ... other cases
    }
  }
  
  reject(code, message, error);
}
```

## Performance Optimization

### 1. Memory Management
```objc
// ios/ExpoFullmoonModule.mm
- (void)handleMemoryWarning {
  if (self.model) {
    [self.model purgeCache];
  }
  
  // Release non-essential resources
  @autoreleasepool {
    // Clean up temporary buffers
  }
}

- (void)dealloc {
  [self cleanup];
}
```

### 2. Metal Configuration
```objc
- (void)configureMetalDevice {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  if (!device) {
    NSLog(@"Metal is not supported on this device");
    return;
  }
  
  // Configure shared event handler
  self.metalEventHandler = [MTLSharedEventListener new];
  
  // Set up command queue
  self.commandQueue = [device newCommandQueue];
}
```

## Distribution

### 1. Package Release
```json
// package.json
{
  "files": [
    "build",
    "ios",
    "android",
    "!**/__tests__",
    "!**/__fixtures__",
    "!**/__mocks__"
  ],
  "publishConfig": {
    "access": "public"
  }
}
```

### 2. Version Management
```bash
# Update version
npm version patch|minor|major

# Build and publish
npm run build
npm publish
```

## Debugging

### 1. Debug Build Configuration
```ruby
# ios/ExpoFullmoon.podspec
s.pod_target_xcconfig = {
  'GCC_PREPROCESSOR_DEFINITIONS' => ['DEBUG=1'],
  'CLANG_ENABLE_MODULES' => 'YES',
  'DEFINES_MODULE' => 'YES',
  'MTL_ENABLE_DEBUG_INFO' => 'INCLUDE_SOURCE'
}
```

### 2. Logging Setup
```objc
// ios/ExpoFullmoonModule.mm
#ifdef DEBUG
#define FullmoonLog(fmt, ...) NSLog((@"[Fullmoon] " fmt), ##__VA_ARGS__)
#else
#define FullmoonLog(...)
#endif
```

## Format Compatibility

### 1. MLX Integration

The native module integrates directly with Apple's MLX framework for efficient inference:

```swift
import MLX

class MLXModule: NSObject {
    private var model: MLXModel?
    private var tokenizer: MLXTokenizer?
    
    func initialize(path: String, config: [String: Any]) throws {
        // Initialize MLX model and tokenizer
        model = try MLXModel(path: path)
        tokenizer = try MLXTokenizer(model: model!)
    }
    
    func generate(prompt: String, config: [String: Any]) throws -> String {
        // Generate text using MLX
        let result = try model!.generate(prompt: prompt, config: config)
        return result
    }
}
```

This provides direct access to MLX's features:
- Metal acceleration
- Memory optimization
- Efficient tokenization
- Automatic batching

## Maintenance

### 1. Version Updates
```bash
# Update MLX
cd ios
pod update MLX
cd ..

# Update Expo
expo upgrade

# Update dependencies
npm update
```

### 2. Patch Management
```bash
# Create patch
npx patch-package expo-fullmoon

# Apply patches
npx patch-package
``` 