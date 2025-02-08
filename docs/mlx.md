# MLX Integration Guide

⚠️ **IMPORTANT: HANDS OFF MLX** ⚠️
MLX is managed through Swift Package Manager (SPM) in the Xcode project.
DO NOT try to manage it through CocoaPods or any other way.
LEAVE IT ALONE.

## C++ Headers in TurboModules

When building TurboModules, use Folly's C++ header wrappers instead of standard C++ headers:

✅ DO:
```cpp
#include <folly/Memory.h>  // instead of <memory>
#include <folly/Optional.h>  // instead of <optional>
#include <folly/dynamic.h>
```

❌ DON'T:
```cpp
#include <memory>     // wrong
#include <optional>   // wrong
#include <string>     // wrong
#include <tuple>      // wrong
```

Let React Native's build system provide all the necessary infrastructure. Don't add custom header search paths or C++ configurations.

## C++ Headers Issue with Static Frameworks

When using MLX with React Native's new architecture (Fabric/TurboModules) and static frameworks, we encounter an issue where C++ standard library headers are not found. This is because:

1. Static frameworks require each module to have its own access to C++ headers
2. React Native uses RCT-Folly to provide C++ standard library headers
3. Direct system C++ headers don't work with static frameworks in this setup

## Solution Steps

### 1. Update Podspec Configuration

The podspec needs to be configured to use RCT-Folly's C++ headers instead of system headers:

```ruby
s.pod_target_xcconfig = {
  'DEFINES_MODULE' => 'YES',
  'SWIFT_VERSION' => '5.9',
  'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20',
  'CLANG_CXX_LIBRARY' => 'libc++',
  'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) COCOAPODS=1',
  'HEADER_SEARCH_PATHS' => [
    '$(inherited)',
    '"$(PODS_ROOT)/boost"',
    '"$(PODS_ROOT)/RCT-Folly"',
    '"$(PODS_ROOT)/RCT-Folly/folly"',
    '"$(PODS_ROOT)/DoubleConversion"',
    '"$(PODS_ROOT)/Headers/Private/React-Core"',
    '"$(PODS_ROOT)/Headers/Public/React-hermes"',
    '"$(PODS_ROOT)/Headers/Public/hermes-engine"',
    '"$(PODS_ROOT)/Headers/Public/ReactCommon"',
    '"$(PODS_ROOT)/Headers/Public/React-RCTFabric"'
  ].join(' ')
}

# Required dependencies for C++ support
s.dependency "React-Core"
s.dependency "React-RCTFabric"
s.dependency "React-Codegen"
s.dependency "RCT-Folly"
s.dependency "RCTRequired"
s.dependency "RCTTypeSafety"
s.dependency "ReactCommon/turbomodule/core"
```

### 2. Update TurboModule Headers

In your TurboModule headers, use RCT-Folly's paths:

```cpp
#include <folly/Memory.h>
#include <folly/Optional.h>
#include <folly/dynamic.h>
```

### 3. Clean Build Process

After making these changes:

1. Remove existing pods:
   ```bash
   rm -rf ios/Pods ios/build
   ```

2. Reinstall pods:
   ```bash
   cd ios && pod install
   ```

### 4. Verify Integration

Check that C++ headers are properly resolved by:

1. Building the project
2. Checking that no C++ header-related errors occur
3. Verifying TurboModule functionality

## Common Issues

1. **Missing Headers**: If you still see missing header errors, verify that all paths in `HEADER_SEARCH_PATHS` exist in your `Pods` directory.

2. **Version Conflicts**: Ensure your C++ standard version matches React Native's requirements (currently c++20).

3. **Static Framework Issues**: If using static frameworks, make sure all C++ dependencies are properly linked.

## Notes

- This setup is specific to React Native's new architecture with static frameworks
- The solution leverages React Native's own C++ infrastructure through RCT-Folly
- Regular system C++ headers won't work in this configuration
- Keep this documentation updated as React Native's architecture evolves 