/**
 * RNLlamaSpec.h - Native Specification for the Llama RN Module
 * 
 * This header defines the protocol interface for the LlamaRN TurboModule,
 * providing the contract between JavaScript and native Objective-C code.
 * It defines all available methods that can be called from JavaScript.
 * 
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 */

#pragma once

#ifdef RCT_NEW_ARCH_ENABLED
// First try the standard path
#if __has_include(<React/RCTTurboModule.h>)
#import <React/RCTTurboModule.h>
// If not found, try the path for newer versions of React Native
#elif __has_include(<ReactCommon/RCTTurboModule.h>)
#import <ReactCommon/RCTTurboModule.h>
// If that's also not found, try yet another path sometimes used
#elif __has_include("RCTTurboModule.h")
#import "RCTTurboModule.h"
#else
// Provide a fallback to avoid the compile error
#define RCT_EXPORT_METHOD(method) __attribute__((used)) method
#define RCT_EXPORT_SYNCHRONOUS_METHOD(method) __attribute__((used)) method
// Define any other missing macros to make compilation proceed
#endif
#include <string>
#include <vector>

/**
 * Native spec protocol for the RNLlama TurboModule.
 * This interface provides the contract between JavaScript and native code.
 */
@protocol NativeRNLlamaSpec <RCTTurboModule>

/**
 * Toggle native module logging.
 * 
 * @param enabled Whether to enable logging
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)toggleNativeLog:(BOOL)enabled
              withResolve:(RCTPromiseResolveBlock)resolve
               withReject:(RCTPromiseRejectBlock)reject;

/**
 * Set the maximum number of contexts that can be created.
 * 
 * @param limit Maximum number of contexts
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)setContextLimit:(double)limit
            withResolver:(RCTPromiseResolveBlock)resolve
            withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Get model information from a file path.
 * 
 * @param path Path to the model file
 * @param skip Array of information types to skip
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)modelInfo:(NSString *)path
         withSkip:(NSArray *)skip
     withResolver:(RCTPromiseResolveBlock)resolve
     withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Initialize a Llama model context with the given parameters.
 * 
 * @param contextId Unique identifier for the context
 * @param contextParams Configuration parameters
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)initContext:(double)contextId
 withContextParams:(NSDictionary *)contextParams
      withResolver:(RCTPromiseResolveBlock)resolve
      withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Get formatted chat text using the model's chat template.
 * 
 * @param contextId Context identifier
 * @param messages JSON string of chat messages
 * @param chatTemplate Chat template string
 * @param params Additional parameters
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)getFormattedChat:(double)contextId
           withMessages:(NSString *)messages
           withTemplate:(NSString *)chatTemplate
            withParams:(NSDictionary *)params
          withResolver:(RCTPromiseResolveBlock)resolve
          withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Load a session from a file.
 * 
 * @param contextId Context identifier
 * @param filePath Path to the session file
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)loadSession:(double)contextId
      withFilePath:(NSString *)filePath
      withResolver:(RCTPromiseResolveBlock)resolve
      withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Save a session to a file.
 * 
 * @param contextId Context identifier
 * @param filePath Path to save the session
 * @param size Maximum size to save
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)saveSession:(double)contextId
      withFilePath:(NSString *)filePath
          withSize:(double)size
      withResolver:(RCTPromiseResolveBlock)resolve
      withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Generate text completion.
 * 
 * @param contextId Context identifier
 * @param completionParams Completion parameters
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)completion:(double)contextId
    withCompletionParams:(NSDictionary *)completionParams
           withResolver:(RCTPromiseResolveBlock)resolve
           withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Stop text generation.
 * 
 * @param contextId Context identifier
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)stopCompletion:(double)contextId
         withResolver:(RCTPromiseResolveBlock)resolve
         withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Tokenize text.
 * 
 * @param contextId Context identifier
 * @param text Text to tokenize
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)tokenize:(double)contextId
       withText:(NSString *)text
   withResolver:(RCTPromiseResolveBlock)resolve
   withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Convert tokens back to text.
 * 
 * @param contextId Context identifier
 * @param tokens Array of token IDs
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)detokenize:(double)contextId
       withTokens:(NSArray<NSNumber *> *)tokens
     withResolver:(RCTPromiseResolveBlock)resolve
     withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Generate embeddings for text.
 * 
 * @param contextId Context identifier
 * @param text Text to embed
 * @param params Additional parameters
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)embedding:(double)contextId
        withText:(NSString *)text
      withParams:(NSDictionary *)params
    withResolver:(RCTPromiseResolveBlock)resolve
    withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Apply LoRA adapters to the model.
 * 
 * @param contextId Context identifier
 * @param loraAdapters Array of LoRA adapter configurations
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)applyLoraAdapters:(double)contextId
      withLoraAdapters:(NSArray *)loraAdapters
         withResolver:(RCTPromiseResolveBlock)resolve
         withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Remove LoRA adapters from the model.
 * 
 * @param contextId Context identifier
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)removeLoraAdapters:(double)contextId
             withResolver:(RCTPromiseResolveBlock)resolve
             withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Get a list of loaded LoRA adapters.
 * 
 * @param contextId Context identifier
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)getLoadedLoraAdapters:(double)contextId
                withResolver:(RCTPromiseResolveBlock)resolve
                withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Release a context by ID.
 * 
 * @param contextId Context identifier
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)releaseContext:(double)contextId
          withResolver:(RCTPromiseResolveBlock)resolve
          withRejecter:(RCTPromiseRejectBlock)reject;

/**
 * Release all contexts.
 * 
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)releaseAllContexts:(RCTPromiseResolveBlock)resolve
                withReject:(RCTPromiseRejectBlock)reject;

@end

#endif // RCT_NEW_ARCH_ENABLED 