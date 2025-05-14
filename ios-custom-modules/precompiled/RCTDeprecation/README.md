# RCTDeprecation

This is a compatibility module that provides the missing RCTDeprecation.h file required by React Native core components in newer versions.

## Why?

In React Native 0.79.2, there are references to `<RCTDeprecation/RCTDeprecation.h>` in various core header files, but the actual module is missing. This causes build failures when compiling native modules that depend on React Native Core.

## What it does

This module provides the required RCTDeprecation macros:

- `RCT_DEPRECATED`
- `RCT_DEPRECATED_WITH_REPLACEMENT`
- `RCT_EXTERN_MODULE`

It simply defines these macros without any actual implementation, allowing the build to complete successfully.

## Installation

The module is installed automatically by the llama-rn expo plugin. 