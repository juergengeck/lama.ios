#ifndef JSICompat_h
#define JSICompat_h

// Attempt to include JSI. If this fails, podspec header_search_paths are key.
#include <jsi/jsi.h>

// Include CallInvoker for JSI <-> Native calls
#ifdef __cplusplus
#include <ReactCommon/CallInvoker.h>
#endif

// Other JSI-related compatibility definitions can go here.

#endif /* JSICompat_h */ 