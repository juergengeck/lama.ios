/**
 * UDPModuleConstants.mm
 * 
 * Implementation of constants for the UDP module
 */

#import "UDPModuleConstants.h"

// Event Names
NSString * const UDPEventGeneral = @"udp";
NSString * const UDPEventMessage = @"message";
NSString * const UDPEventError = @"error";
NSString * const UDPEventListening = @"listening";
NSString * const UDPEventClosed = @"closed";

// Option Keys
NSString * const UDPOptionBroadcast = @"broadcast";
NSString * const UDPOptionReuseAddress = @"reuseAddress";
NSString * const UDPOptionIPv6 = @"ipv6";
NSString * const UDPOptionIPv6Only = @"v6Only";
NSString * const UDPOptionRecvBufferSize = @"recvBufferSize";
NSString * const UDPOptionSendBufferSize = @"sendBufferSize";
NSString * const UDPOptionLoopback = @"loopback";

// Event Payload Keys
NSString * const UDPPayloadSocketId = @"socketId";
NSString * const UDPPayloadData = @"data";
NSString * const UDPPayloadAddress = @"address";
NSString * const UDPPayloadPort = @"port";
NSString * const UDPPayloadType = @"type";
NSString * const UDPPayloadCode = @"code";
NSString * const UDPPayloadMessage = @"message";
NSString * const UDPPayloadUserInfo = @"userInfo"; 