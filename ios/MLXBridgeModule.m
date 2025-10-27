/**
 * MLXBridgeModule - Objective-C bridge
 *
 * Exposes Swift MLX module to React Native
 */

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(MLXBridgeModule, RCTEventEmitter)

// Model management
RCT_EXTERN_METHOD(
    loadModel:(NSString *)modelId
    resolver:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

// Chat
RCT_EXTERN_METHOD(
    chat:(NSArray<NSDictionary *> *)messages
    modelId:(NSString *)modelId
    stream:(BOOL)stream
    temperature:(NSNumber *)temperature
    maxTokens:(NSNumber *)maxTokens
    resolver:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

// Model info
RCT_EXTERN_METHOD(
    getAvailableModels:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
    getCurrentModel:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
    unloadModel:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
    isModelLoaded:(NSString *)modelId
    resolver:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject
)

@end
