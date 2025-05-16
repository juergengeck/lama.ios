# C++ Compatibility in UDP Native Modules

## Overview

This document provides detailed information about the C++ compatibility approach used in the UDP native modules. This approach is critical for ensuring proper interoperability between the iOS Objective-C++ code, the React Native C++ internals, and the libc++ standard library.

## The Challenge

React Native's internal C++ code and our native UDP modules both rely on libc++ features, but they may use different versions or have different feature-toggle macros defined. This leads to several potential issues:

1. **ABI Inconsistencies**: When different translation units are compiled with different libc++ feature flags, they may have incompatible binary interfaces.

2. **ODR Violations**: The One Definition Rule (ODR) in C++ requires that any entity is defined exactly once across the entire program. Inconsistent macro definitions can lead to ODR violations.

3. **Linkage Errors**: Mismatched function signatures or class layouts can cause runtime crashes or undefined behavior.

4. **Header Inclusion Order Dependencies**: Depending on the order of includes, different macros might be defined, leading to inconsistent behavior.

## The Solution: Centralized Compatibility Headers

To address these issues, we implemented a centralized compatibility approach:

### 1. UDPCXXCompat.h

This central header file defines all necessary C++ compatibility macros and must be included **first** in all C++ translation units (.mm or .cpp files).

```cpp
// UDPCXXCompat.h
#pragma once

// Enable deprecated C++17 features needed for compatibility with older code
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#endif

// Support for vector<bool> specialization
#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#endif
```

### 2. JSICompat.h

This header provides compatibility with React Native's JSI (JavaScript Interface) headers:

```cpp
// JSICompat.h
#pragma once

#include "UDPCXXCompat.h" // Include the main compat header first

// Forward declarations for JSI types to avoid include order issues
namespace facebook {
  namespace jsi {
    class Runtime;
    class Value;
    class Object;
    // ...other JSI forward declarations as needed
  }
}
```

### 3. Component-Specific Compat Headers

Each major component has its own compatibility header that builds on the central one:

```cpp
// UDPDirectModuleCompat.h
#pragma once

#include "../UDPModule/UDPCXXCompat.h" // Include the main compat header first

// Component-specific definitions and compatibility helpers
```

## Key Macros Explained

### 1. _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES

This macro enables deprecated C++17 features that were removed in the standard but are still needed by some parts of React Native's codebase. Specifically:

- Allows use of `std::allocator<T>::rebind` and other deprecated allocator members
- Maintains compatibility with code written against C++14 standard library interfaces

### 2. _LIBCPP_HAS_NO_INCOMPLETE_FORMAT

This macro disables parts of the C++20 formatting library that might not be fully implemented in the version of libc++ being used. This prevents errors related to incomplete format implementation.

### 3. _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION

This macro enables customizing the `std::vector<bool>` specialization, which is needed for proper compatibility with some React Native internals.

## Implementation Guidelines

### Inclusion Order

All .mm and .cpp files must follow this specific inclusion order:

1. **UDPCXXCompat.h** or a header that includes it
2. Component-specific compat headers
3. Standard library headers
4. React Native headers
5. Other headers

Example:

```cpp
// Good example
#include "UDPCXXCompat.h"         // First: Core compat macros
#include "UDPDirectModuleCompat.h" // Second: Component-specific compat
#include <vector>                  // Third: Standard library headers
#include <jsi/jsi.h>               // Fourth: React Native headers
#include "UDPDirectModule.h"       // Fifth: Project headers

// Bad example - DON'T DO THIS
#include <vector>                  // Standard library first - WRONG!
#include "UDPCXXCompat.h"          // Core compat too late
#include <jsi/jsi.h>
```

### Pragma Directives for Warnings

Use `#pragma` directives to suppress warnings related to deprecated features:

```cpp
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Code using deprecated features

#pragma clang diagnostic pop  // Restore warnings at the end
```

### Testing for Compatibility Issues

To validate that your code follows the compatibility guidelines, you can use the provided verification script:

```bash
./scripts/verify-cpp-compat.sh
```

This script checks each .mm and .cpp file to ensure it includes the appropriate compatibility headers in the correct order.

## Common Compatibility Issues

### 1. Mismatched std::string ABI

**Problem**: If one translation unit uses a different string implementation than another, passing strings between them can cause crashes.

**Solution**: Always include UDPCXXCompat.h first to ensure consistent string implementation.

### 2. Smart Pointer Incompatibilities

**Problem**: Different versions of smart pointer implementations may not be binary compatible.

**Solution**: Use the same compatibility macros consistently and prefer raw pointers at ABI boundaries when necessary.

### 3. Exception Handling Differences

**Problem**: Mixing code with different exception handling models can lead to crashes.

**Solution**: Consistently use the same exception handling model, and properly catch/handle exceptions at ABI boundaries.

## React Native TurboModule Integration

When working with React Native TurboModules, additional care is needed because the TurboModule system relies on specific C++ interfaces.

### 1. RCTTurboModule Protocol

Ensure your module correctly implements the `RCTTurboModule` protocol and includes all required C++ compatibility headers.

### 2. JSI Interface Type Safety

Use strong typing for JSI interfaces to catch compatibility issues at compile time rather than runtime.

## Build Settings Integration

To ensure consistent compilation across the entire project, these same compatibility macros should be included in the project's build settings. This is done automatically by our Expo config plugin:

```js
// llama-rn-plugin.js
const withUDPCpp = config => {
  // Ensure compatibility macros are applied globally
  config = setCompilerFlags(config, {
    ios: {
      OTHER_CPLUSPLUSFLAGS: [
        '$(inherited)',
        '-D_LIBCPP_ENABLE_CXX17_REMOVED_FEATURES=1',
        '-D_LIBCPP_HAS_NO_INCOMPLETE_FORMAT',
        '-D_LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION'
      ]
    }
  });
  
  return config;
};
```

## Recommended Reading

For developers working on the UDP modules, we recommend studying:

1. [React Native TurboModule System](https://github.com/facebook/react-native/blob/main/packages/react-native/ReactCommon/react/nativemodule/core/ReactCommon/TurboModule.h)
2. [The libc++ Standard Library Implementation](https://libcxx.llvm.org/)
3. [C++ ABI Compatibility](https://itanium-cxx-abi.github.io/cxx-abi/)

## Legacy Code Notes

Older versions of our codebase defined compatibility macros separately in each translation unit. This approach has been discontinued because:

1. It led to inconsistent macro definitions across translation units
2. It made code maintenance difficult as changes had to be synchronized across files
3. It increased the risk of ODR violations

All new code should follow the centralized compatibility approach described in this document. 