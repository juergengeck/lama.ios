# LlamaRN v0.5.4 - Cleaned Custom Module

This is a cleaned version of the llama.rn module (v0.5.4) from [https://github.com/mybigday/llama.rn](https://github.com/mybigday/llama.rn).

It contains only the necessary files for iOS integration and removes any residual repository files that aren't needed for the build process.

## Customizations
This module contains customizations that were previously applied via a patch file. The customizations have been preserved in this cleaned module structure.

## Files Included
- Native iOS implementation files (`.h`, `.mm`, `.m`)
- XCode project configuration 
- C++ implementation for llama.cpp integration
- TypeScript/JavaScript interface files
- Pre-built frameworks for iOS devices and simulators

## Usage
This module is used directly by the Lama app build system and is referenced in the iOS podspec configuration.
