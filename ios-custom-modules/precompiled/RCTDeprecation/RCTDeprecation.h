/**
 * RCTDeprecation.h
 * Custom implementation of deprecation macros for React Native
 * This file is used to fix missing header issues in the llama-rn integration
 */

#ifndef RCTDeprecation_h
#define RCTDeprecation_h

// Define the missing macros
#ifndef RCT_DEPRECATED
#define RCT_DEPRECATED(...) __attribute__((deprecated(__VA_ARGS__)))
#endif

#ifndef RCT_DEPRECATED_WITH_REPLACEMENT
#define RCT_DEPRECATED_WITH_REPLACEMENT(replacement) RCT_DEPRECATED(replacement)
#endif 

#ifndef RCT_EXTERN_MODULE
#define RCT_EXTERN_MODULE(...)
#endif

#endif /* RCTDeprecation_h */ 