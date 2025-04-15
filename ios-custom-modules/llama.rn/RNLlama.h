/**
 * RNLlama.h - React Native Llama Module Header
 * 
 * This header defines the RNLlama module class for React Native integration.
 * The module provides native Objective-C bindings for LLaMA inference in iOS.
 * 
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 */

#import <React/RCTEventEmitter.h>
#import <React/RCTBridgeModule.h>

// TODO: Use RNLlamaSpec (Need to refactor NSDictionary usage)
@interface RNLlama : RCTEventEmitter <RCTBridgeModule>

@end
