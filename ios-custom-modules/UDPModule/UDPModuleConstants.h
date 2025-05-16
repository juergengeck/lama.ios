/**
 * UDPModuleConstants.h
 * 
 * Constants for the UDP module
 */

#pragma once

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

// Event Names
extern NSString * const UDPEventGeneral;       // General UDP events
extern NSString * const UDPEventMessage;       // UDP message received events  
extern NSString * const UDPEventError;         // UDP error events
extern NSString * const UDPEventListening;     // Socket listening status events
extern NSString * const UDPEventClosed;        // Socket closed events

// Option Keys
extern NSString * const UDPOptionBroadcast;    // Enable broadcast mode
extern NSString * const UDPOptionReuseAddress; // Allow address reuse
extern NSString * const UDPOptionIPv6;         // Use IPv6
extern NSString * const UDPOptionIPv6Only;     // Use IPv6 only mode
extern NSString * const UDPOptionRecvBufferSize; // Receive buffer size
extern NSString * const UDPOptionSendBufferSize; // Send buffer size
extern NSString * const UDPOptionLoopback;     // Enable multicast loopback

// Event Payload Keys
extern NSString * const UDPPayloadSocketId;    // Socket ID
extern NSString * const UDPPayloadData;        // Message data
extern NSString * const UDPPayloadAddress;     // Remote address
extern NSString * const UDPPayloadPort;        // Remote port
extern NSString * const UDPPayloadType;        // Event type
extern NSString * const UDPPayloadCode;        // Error code
extern NSString * const UDPPayloadMessage;     // Error message
extern NSString * const UDPPayloadUserInfo;    // Additional user info

NS_ASSUME_NONNULL_END 