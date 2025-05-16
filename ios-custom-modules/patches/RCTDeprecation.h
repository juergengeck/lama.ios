/**
 * RCTDeprecation.h
 *
 * This header provides React Native compatibility macros for deprecated APIs.
 * It overrides the problematic RCT_DEPRECATED macro to ensure it works correctly
 * in Objective-C with proper semicolon handling.
 */

#pragma once

// Undefine any existing macros
#ifdef RCT_DEPRECATED
#undef RCT_DEPRECATED
#endif

#ifdef RCT_DEPRECATED_WITH_REPLACEMENT
#undef RCT_DEPRECATED_WITH_REPLACEMENT
#endif

// Define fixed macros for Objective-C and C++
// With context-specific handling for property declarations
#ifdef __cplusplus
// C++ mode - no semicolons
#define RCT_DEPRECATED __attribute__((deprecated))
#define RCT_DEPRECATED_WITH_REPLACEMENT(replacement) __attribute__((deprecated("Use " #replacement " instead")))
#else
// Objective-C mode - add semicolons for property declarations
#define RCT_DEPRECATED __attribute__((deprecated));
#define RCT_DEPRECATED_WITH_REPLACEMENT(replacement) __attribute__((deprecated("Use " #replacement " instead")));
#endif

// These macros need to match what RCTBridgeModule.h expects for the deprecated functionality
#define RCT_EXTERN_MODULE(...)
#define RCT_EXTERN_REMAP_MODULE(...)

// Flag to indicate this header has been included
#define RCT_DEPRECATION_FIXED 1 