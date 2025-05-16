/**
 * UDPRCTCompat.h
 *
 * Compatibility header for React Native macros and defines
 * Uses a minimal approach to ensure compatibility with React Native's New Architecture
 */

#pragma once

// Import React's standard headers first
#import <React/RCTDefines.h>

// Only define the macros if they're not already defined
#ifndef RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH

// Setup for accessing React Native's RCTDeprecation
#ifndef RCT_EXTERN
#define RCT_EXTERN extern
#endif

// Define UDP-specific compatibility macros that don't interfere with React Native
#define UDP_DEPRECATED __attribute__((deprecated))
#define UDP_DEPRECATED_WITH_REPLACEMENT(replacement) __attribute__((deprecated("Use " #replacement " instead")))

// Flag that we've defined our compatible macros
#define RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH 1

#endif // RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH 