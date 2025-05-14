/**
 * UDPDirectModuleCompat.h
 * 
 * UDPDirectModule-specific compatibility layer
 * 
 * This file imports the shared UDPModuleCompat.h compatibility header
 * and adds any UDPDirectModule-specific functionality. It provides a clean
 * boundary between the shared compatibility layer and module-specific needs.
 */

#pragma once

// Import the shared compatibility header first
#include "../UDPModule/UDPModuleCompat.h"

// Only include JSI-specific headers in C++ context
#ifdef __cplusplus

namespace UDPDirectModule {
namespace Compat {

/**
 * UDPDirectSocketBridge
 * 
 * Enum for mapping different socket implementations
 */
enum UDPDirectSocketBridge {
    SOCKET_BRIDGE_NONE = 0,
    SOCKET_BRIDGE_UDP_MODULE = 1,
    SOCKET_BRIDGE_DIRECT_SOCKET = 2
};

/**
 * BufferControl
 * 
 * Struct for tracking buffer metadata
 */
struct BufferControl {
    size_t size;
    bool isReleased;
    
    BufferControl(size_t initialSize) : size(initialSize), isReleased(false) {}
};

/**
 * Forward-declare classes from main module
 */
class SharedBufferHostObject;

/**
 * VerifyCompatibilityLayerWorks
 * 
 * Module-specific verification function
 */
inline bool VerifyCompatibilityLayerWorks() {
    // First check the base compatibility layer
    bool baseWorks = UDPModuleCompat::VerifyCompatibilityLayerWorks();
    // Then add any additional checks specific to UDPDirectModule
    return baseWorks;
}

}} // namespace UDPDirectModule::Compat 

// Special type handling for direct/objective-C++ boundary
#ifdef __OBJC__
@class UDPDirectModuleObjC;
typedef UDPDirectModuleObjC * _Nullable UDPDirectModuleObjCPointer;
#else
struct UDPDirectModuleObjC;
typedef UDPDirectModuleObjC * _Nullable UDPDirectModuleObjCPointer;
#endif

#endif // __cplusplus 