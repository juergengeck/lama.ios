/**
 * UDPRCTCompat.h
 *
 * UDP module-specific compatibility macros
 * Does NOT override React Native macros
 */

#pragma once

// Define UDP-specific macros to avoid conflicts with React Native
#define UDP_DEPRECATED __attribute__((deprecated))
#define UDP_DEPRECATED_WITH_MSG(msg) __attribute__((deprecated(msg)))
#define UDP_NONNULL __attribute__((nonnull))
#define UDP_WARN_UNUSED_RESULT __attribute__((warn_unused_result)) 