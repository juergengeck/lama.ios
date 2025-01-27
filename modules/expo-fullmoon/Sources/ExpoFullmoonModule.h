#import <ExpoModulesCore/ExpoModulesCore.h>

@interface ExpoFullmoonModule : EXExportedModule

// Public methods and properties
- (void)initialize:(NSDictionary *)config
         resolver:(EXPromiseResolveBlock)resolve
         rejecter:(EXPromiseRejectBlock)reject;

- (void)generate:(NSDictionary *)params
        resolver:(EXPromiseResolveBlock)resolve
        rejecter:(EXPromiseRejectBlock)reject;

- (void)tokenize:(NSString *)text
        resolver:(EXPromiseResolveBlock)resolve
        rejecter:(EXPromiseRejectBlock)reject;

- (void)detokenize:(NSArray *)tokens
          resolver:(EXPromiseResolveBlock)resolve
          rejecter:(EXPromiseRejectBlock)reject;

- (void)loadState:(NSString *)path
         resolver:(EXPromiseResolveBlock)resolve
         rejecter:(EXPromiseRejectBlock)reject;

- (void)saveState:(NSString *)path
         resolver:(EXPromiseResolveBlock)resolve
         rejecter:(EXPromiseRejectBlock)reject;

- (void)stopGeneration;
- (void)cleanup;
- (void)purgeCache;

- (void)checkMetalSupport:(EXPromiseResolveBlock)resolve
                rejecter:(EXPromiseRejectBlock)reject;

@end 