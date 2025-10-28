/**
 * RCTM LXModule.mm
 * Objective-C++ implementation for MLX TurboModule
 *
 * Adapter pattern: Forwards TurboModule calls to Swift implementation
 */

#import "RCTMLXModule.h"
#import <React/RCTBridge+Private.h>
#import <ReactCommon/TurboModule.h>
#import <ReactCommon/TurboModuleUtils.h>
#import <ReactCommon/CallInvoker.h>
#import <jsi/jsi.h>

#ifdef RCT_NEW_ARCH_ENABLED
#import <MLXModuleSpec/MLXModuleSpec.h>
#endif

using namespace facebook::react;

@implementation RCTMLXModule {
    id _swiftModule;  // Use id instead of MLXModule* - runtime lookup
}

RCT_EXPORT_MODULE(MLXModule)

+ (BOOL)requiresMainQueueSetup {
    return YES;  // MLX operations need main queue
}

- (instancetype)init {
    self = [super init];
    if (self) {
        // Runtime lookup of Swift class from main target
        Class MLXModuleClass = NSClassFromString(@"MLXModule");
        if (MLXModuleClass) {
            _swiftModule = [[MLXModuleClass alloc] init];
            NSLog(@"[RCTMLXModule] Initialized with Swift implementation");
        } else {
            NSLog(@"[RCTMLXModule] ERROR: MLXModule class not found!");
        }
    }
    return self;
}

#pragma mark - Module Methods (Forward to Swift)

RCT_EXPORT_METHOD(loadModel:(NSString *)modelId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    NSLog(@"[RCTMLXModule] loadModel called for: %@", modelId);

    if (!_swiftModule) {
        NSLog(@"[RCTMLXModule] ERROR: Swift module is nil!");
        reject(@"MODULE_NOT_FOUND", @"MLXModule Swift implementation not found", nil);
        return;
    }

    NSLog(@"[RCTMLXModule] Forwarding to Swift implementation...");
    [_swiftModule loadModel:modelId resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(chat:(NSArray<NSDictionary *> *)messages
                  modelId:(NSString *)modelId
                  stream:(BOOL)stream
                  temperature:(NSNumber *)temperature
                  maxTokens:(NSNumber *)maxTokens
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule chat:messages
               modelId:modelId
                stream:stream
           temperature:temperature
             maxTokens:maxTokens
              resolver:resolve
              rejecter:reject];
}

RCT_EXPORT_METHOD(getAvailableModels:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule getAvailableModels:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(getCurrentModel:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule getCurrentModel:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(unloadModel:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule unloadModel:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(isModelLoaded:(NSString *)modelId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule isModelLoaded:modelId resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(getLastLoadedModelPath:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    [_swiftModule getLastLoadedModelPath:resolve rejecter:reject];
}

#pragma mark - Lifecycle

- (void)invalidate {
    NSLog(@"[RCTMLXModule] invalidate called");
    _swiftModule = nil;
}

@end
