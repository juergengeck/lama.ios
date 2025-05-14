/**
 * UDPModuleCompat.h
 *
 * Comprehensive compatibility header for UDP modules
 * 
 * This file provides C++ compatibility definitions required for building
 * UDP socket modules with modern C++ and React Native JSI integration.
 * It is shared by both UDPModule and UDPDirectModule to ensure consistent
 * behavior across module boundaries.
 */

#pragma once

// ========================= C++ Standards Compatibility ======================

// Enable C++17 removed features to maintain compatibility with older code
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT 1
#endif

// Support for availability custom vector bool specialization
#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#endif

// ========================= React Native Headers ============================

// Only include JSI headers in C++ contexts
#ifdef __cplusplus
#include <jsi/jsi.h>
#include <functional>
#include <memory>
#include <string>
#include <vector>
#include <unordered_map>
#endif

// ========================= Nullability Compatibility =======================

// Define nullability macros for mixed Objective-C/C++ code if not already defined
#ifndef NS_ASSUME_NONNULL_BEGIN
#define NS_ASSUME_NONNULL_BEGIN
#endif

#ifndef NS_ASSUME_NONNULL_END
#define NS_ASSUME_NONNULL_END
#endif

#ifndef _Nullable
#define _Nullable
#endif

#ifndef _Nonnull
#define _Nonnull
#endif

// ========================= UDP Module Compatibility Namespace ==============

#ifdef __cplusplus
namespace UDPModuleCompat {

/**
 * VerifyCompatibilityLayerWorks
 * 
 * Simple testing function to verify that the compatibility layer is properly included
 * and accessible from other files.
 * 
 * @return true if the compatibility layer is working
 */
inline bool VerifyCompatibilityLayerWorks() {
    return true;
}

/**
 * UDP Module Error Codes
 * 
 * Centralized error codes for UDP modules
 */
enum UDPErrorCode {
    UDP_ERROR_NONE = 0,
    UDP_ERROR_SOCKET_CREATE_FAILED = 1001,
    UDP_ERROR_BIND_FAILED = 1002,
    UDP_ERROR_SEND_FAILED = 1003,
    UDP_ERROR_OPTION_FAILED = 1004,
    UDP_ERROR_ADDRESS_FAILED = 1005,
    UDP_ERROR_MULTICAST_FAILED = 1006,
    UDP_ERROR_ALREADY_CLOSED = 1007,
    UDP_ERROR_INVALID_SOCKET = 1008,
    UDP_ERROR_INVALID_BUFFER = 1009
};

} // namespace UDPModuleCompat 
#endif // __cplusplus 