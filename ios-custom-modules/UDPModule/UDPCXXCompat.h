/**
 * UDPCXXCompat.h
 * 
 * Central configuration file for libc++ features and ABI compatibility.
 * This file should be included before any standard library headers
 * to ensure consistent ABI expectations across all translation units.
 * 
 * See detailed explanation in CPP-COMPATIBILITY.md
 */

#pragma once

// Enable deprecated C++17 features that are needed for compatibility with React Native
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT 1
#endif

// Add support for vector<bool> specialization
#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION 1
#endif

// Add any other libc++ configuration macros here
// This ensures all translation units see the same configuration 