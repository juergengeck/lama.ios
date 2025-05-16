# UDP Module for React Native

This directory contains the UDP networking module implementation for React Native.

## C++ Compatibility

The UDP module uses C++ features that require special configuration to work properly with libc++ and React Native. This includes several libc++ feature-toggle macros:

- `_LIBCPP_ENABLE_CXX17_REMOVED_FEATURES`: Enables deprecated C++17 features needed for compatibility
- `_LIBCPP_HAS_NO_INCOMPLETE_FORMAT`: Support for newer allocator_traits implementation
- `_LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION`: Support for vector<bool> specialization

### Important: Central Configuration

To avoid ABI inconsistencies and ODR (One Definition Rule) violations, these macros are centralized in:

```
UDPCXXCompat.h
```

**Always include this header first** in any C++ translation unit (.mm or .cpp files). 

Do not define these macros locally in individual translation units, as it can lead to ABI inconsistencies when different TUs compile with different macro values.

## Build Settings

For maximum compatibility, these same macros should ideally be included in the project's `OTHER_CFLAGS` setting. This is done automatically through the Expo config plugin.

## Legacy Code

Older versions of this code defined these macros separately in each translation unit. This practice has been discontinued to improve code maintainability and avoid potential ODR violations. 