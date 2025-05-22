#pragma once

// UDPErrorCodes.h – central place for structured error identifiers that are surfaced to JS.
// These strings are exported via TurboModule constants so TypeScript can use a string-union.
// Keep them stable – changing a code is a breaking change for JS.

// Socket lifecycle
static NSString * const UDP_ERR_SOCKET_NOT_FOUND        = @"ERR_SOCKET_NOT_FOUND";      // id unknown
static NSString * const UDP_ERR_ALREADY_BOUND          = @"ERR_ALREADY_BOUND";         // bind called twice
static NSString * const UDP_ERR_SOCKET_CLOSED          = @"ERR_SOCKET_CLOSED";         // operation attempted after close

// Parameter validation
static NSString * const UDP_ERR_INVALID_ARGUMENTS      = @"ERR_INVALID_ARGUMENTS";
static NSString * const UDP_ERR_INVALID_BASE64         = @"ERR_INVALID_BASE64";
static NSString * const UDP_ERR_INVALID_ADDRESS      = @"ERR_INVALID_ADDRESS";

// System failures
static NSString * const UDP_ERR_BIND_FAILED            = @"ERR_BIND_FAILED";
static NSString * const UDP_ERR_SEND_FAILED            = @"ERR_SEND_FAILED";
static NSString * const UDP_ERR_RECEIVE_FAILED         = @"ERR_RECEIVE_FAILED";
static NSString * const UDP_ERR_BEGIN_RECEIVE_FAILED   = @"ERR_BEGIN_RECEIVE_FAILED";

// Internal
static NSString * const UDP_ERR_INTERNAL_EXCEPTION     = @"ERR_INTERNAL_EXCEPTION"; 