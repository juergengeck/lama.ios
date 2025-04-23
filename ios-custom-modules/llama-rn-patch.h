/**
 * llama-rn-patch.h
 *
 * This header provides compatibility fixes for the llama.rn native module
 * to work with ARC-enabled projects.
 */

// Provide ARC-compatible alternatives for manual memory management
#if __has_feature(objc_arc)
    #define LLAMA_RETAIN(x) (x)
    #define LLAMA_RELEASE(x)
    #define LLAMA_AUTORELEASE(x) (x)
    #define LLAMA_SUPER_DEALLOC
    #define LLAMA_BRIDGE_CAST(x) (__bridge void *)(x)
    #define LLAMA_BRIDGE_RETAINED_CAST(x) (__bridge_retained void *)(x)
    #define LLAMA_BRIDGE_TRANSFER_CAST(x) (__bridge_transfer id)(x)
#else
    #define LLAMA_RETAIN(x) [(x) retain]
    #define LLAMA_RELEASE(x) [(x) release]
    #define LLAMA_AUTORELEASE(x) [(x) autorelease]
    #define LLAMA_SUPER_DEALLOC [super dealloc]
    #define LLAMA_BRIDGE_CAST(x) (x)
    #define LLAMA_BRIDGE_RETAINED_CAST(x) (x)
    #define LLAMA_BRIDGE_TRANSFER_CAST(x) (x)
#endif

// Dispatch queue compatibility for ARC
#if __has_feature(objc_arc)
    #define LLAMA_DISPATCH_RETAIN(x)
    #define LLAMA_DISPATCH_RELEASE(x)
#else
    #define LLAMA_DISPATCH_RETAIN(x) dispatch_retain(x)
    #define LLAMA_DISPATCH_RELEASE(x) dispatch_release(x)
#endif 