/**
 * UDPModuleCompat.h
 *
 * UDP module compatibility declarations - does not modify React Native code
 */

#pragma once

// UDP-specific namespace to avoid conflicts
namespace UDPModuleCompat {

/**
 * UDP Module Error Codes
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

/**
 * Simple function to verify the compatibility layer works
 */
bool VerifyCompatibilityLayerWorks();

} // namespace UDPModuleCompat 