/**
 * ========================================================================
 * IMPORTANT: ANDROID CUSTOM MODULES STAGING AREA
 * ========================================================================
 * 
 * This file is part of the android-custom-modules directory which serves as a 
 * STAGING AREA for Expo prebuild process.
 * 
 * During the Expo prebuild process, files from this directory will be copied 
 * into the generated Android project. This allows us to maintain custom native 
 * modules separately from the auto-generated Android code.
 * 
 * DO NOT modify files directly in the generated Android project as those changes
 * will be overwritten on subsequent prebuilds. Instead, make changes here
 * and then run the prebuild process again.
 * 
 * ========================================================================
 * 
 * index.js - Main entry point for llama-rn package (Android version)
 * 
 * This module provides React Native bindings for LLaMA inference
 * Direct exports from the native module ensure Metro bundler compatibility
 */

import { NativeModules } from 'react-native';

// Get direct reference to the native module
const { RNLlama } = NativeModules;

if (!RNLlama) {
  console.error('RNLlama native module not found - module may not be properly linked');
  throw new Error('RNLlama native module is not available');
}

// Log successful initialization
console.log('[Llama.RN] Native Llama Module initialized successfully (Android)');
console.log('[Llama.RN] Available methods:', Object.keys(RNLlama).join(', '));

// Export all functions directly using the exact native function names
// Correctly map the native functions to our expected function names
export const initLlama = RNLlama.initContext;
export const loadLlamaModelInfo = RNLlama.modelInfo;
export const toggleNativeLog = RNLlama.toggleNativeLog;
export const setContextLimit = RNLlama.setContextLimit;
export const releaseAllLlama = RNLlama.releaseAllContexts;

// Default export matches named exports for flexibility
export default {
  initLlama,
  loadLlamaModelInfo,
  toggleNativeLog,
  setContextLimit,
  releaseAllLlama
};

// CommonJS compatibility with direct function access
export const lib = {
  commonjs: {
    initLlama,
    loadLlamaModelInfo,
    toggleNativeLog,
    setContextLimit,
    releaseAllLlama
  }
}; 