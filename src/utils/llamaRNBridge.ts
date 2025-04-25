/**
 * LlamaRNBridge - Bridge between JavaScript and native llama.rn module
 * 
 * This module provides access to the standard llama.rn module from node_modules.
 */

// Import the standard module with its proper types
import LlamaRN, { 
  LlamaContextInfo,
  InitLlamaParams,
  PredictParams,
  PredictResult
} from 'llama.rn';

// Explicitly cast to any to work around potential type issues
const Llama = LlamaRN as any;

// Re-export the module API
export const LlamaBridge = Llama;

// Re-export types for convenience
export { LlamaContextInfo, InitLlamaParams, PredictParams, PredictResult };

// For fallbacks when the API doesn't support full context info
interface FallbackContextInfo {
  contextId?: string;
  model?: string;
  [key: string]: any;
}

/**
 * Check if the LlamaRN module is available on this platform
 */
export function isAvailable(): boolean {
  try {
    return typeof Llama.getVersion === 'function';
  } catch (e) {
    console.log('[LlamaBridge] Error checking module availability:', e);
    return false;
  }
}

/**
 * Initialize a Llama model and return context info
 */
export const initLlama = async (params: InitLlamaParams): Promise<LlamaContextInfo> => {
  const startTime = Date.now();
  
  try {
    console.log(`[LlamaBridge] Initializing model: ${params.model.split('/').pop()}`);
    
    // Call the standard module with our params
    const result = await Llama.initLlama(params);
    
    const elapsed = Date.now() - startTime;
    console.log(`[LlamaBridge] Initialization completed in ${elapsed}ms`);
    
    return result;
  } catch (error) {
    console.error('[LlamaBridge] Model initialization error:', error);
    throw error;
  }
};

/**
 * Generate text completion for a prompt
 */
export const prompt = async (
  contextId: number | string,
  promptText: string,
  params: PredictParams = {}
): Promise<PredictResult> => {
  const ctx = contextId.toString();
  
  try {
    console.log(`[LlamaBridge] Calling completion for contextId ${ctx} with prompt length ${promptText.length}`);
    
    // Standard API predict method
    const result = await Llama.predict(ctx, promptText, params);
    
    return result;
  } catch (error) {
    console.error('[LlamaBridge] Prompt error:', error);
    throw error;
  }
};

/**
 * Release a model context to free memory
 */
export const release = async (contextId: number | string): Promise<boolean> => {
  const ctx = contextId.toString();
  
  try {
    console.log(`[LlamaBridge] Releasing context ${ctx}`);
    await Llama.releaseContext(ctx);
    return true;
  } catch (error) {
    console.error('[LlamaBridge] Release error:', error);
    throw error;
  }
};

/**
 * Get the llama.rn version
 */
export const getVersion = async (): Promise<string> => {
  try {
    return await Llama.getVersion();
  } catch (error) {
    console.error('[LlamaBridge] Error getting version:', error);
    throw error;
  }
};

/**
 * Get information about a model file
 */
export const getModelFileInfo = async (filePath: string, skipKeys: string[] = []): Promise<Record<string, any>> => {
  try {
    // Standard API doesn't directly support this
    console.warn('[LlamaBridge] getModelFileInfo not supported by standard API');
    return { path: filePath };
  } catch (error) {
    console.error(`[LlamaBridge] Error getting model info: ${error}`);
    throw error;
  }
};

/**
 * Get information about a context
 */
export const getContextInfo = async (contextId: number | string): Promise<FallbackContextInfo> => {
  const ctx = contextId.toString();
  
  try {
    // Standard API doesn't support this directly
    return { contextId: ctx, model: 'unknown' };
  } catch (error) {
    console.error('[LlamaBridge] getContextInfo error:', error);
    throw error;
  }
};

/**
 * Get a list of available contexts
 */
export const listContexts = async (): Promise<FallbackContextInfo[]> => {
  try {
    // Standard API doesn't support this directly 
    return [];
  } catch (error) {
    console.error('[LlamaBridge] listContexts error:', error);
    throw error;
  }
}; 