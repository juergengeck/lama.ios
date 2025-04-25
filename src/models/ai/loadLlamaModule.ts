import { Platform } from 'react-native';

// Define the expected interface of the llama.rn module
export interface LlamaRNModule {
  isAvailable: () => boolean;
  isPlatformSupported: () => boolean;
  initLlama?: (params: any) => Promise<any>;
  predict?: (contextId: string, prompt: string, params: any) => Promise<any>;
  releaseContext?: (contextId: string) => Promise<void>;
  getVersion?: () => Promise<string>;
  [key: string]: any; // Add index signature to allow dynamic property access
}

// Module state
let llama: any = null;
let moduleAvailable = false;
let moduleLoading = false;

// Module wrapper with utility methods
export let llamaModule: LlamaRNModule = {
  isAvailable: () => moduleAvailable,
  isPlatformSupported: () => Platform.OS === 'ios'
};

/**
 * Load the llama module dynamically
 * This avoids the "Native module not available" errors when the module is imported
 * but not yet fully initialized.
 */
export async function loadLlamaModule(): Promise<LlamaRNModule> {
  if (llama !== null) {
    return llama;
  }
  
  if (moduleLoading) {
    // Wait for existing load operation to complete
    while(moduleLoading) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return llama;
  }
  
  moduleLoading = true;
  
  try {
    // Only attempt to load on iOS
    if (Platform.OS === 'ios') {
      console.log('[LlamaModule] Dynamically importing llama.rn module');
      
      // Use dynamic import instead of require
      const importedModule = await import('llama.rn');
      
      if (importedModule && Object.keys(importedModule).length > 0) {
        console.log('[LlamaModule] Successfully loaded llama.rn module dynamically');
        
        // Log available methods for debugging
        const methods = Object.keys(importedModule);
        console.log('[LlamaModule] Available methods:', methods.join(', '));
        
        // Set module as available
        moduleAvailable = true;
        
        // Cast to any to avoid TypeScript errors
        const moduleDefault = importedModule.default as any || importedModule;
        llama = moduleDefault;
        
        // Update llamaModule with methods from the loaded module
        for (const key of methods) {
          const value = importedModule[key as keyof typeof importedModule];
          if (typeof value === 'function' || typeof value === 'object') {
            llamaModule[key] = value;
          }
        }
        
        // Copy methods from default export if it exists
        if (moduleDefault && typeof moduleDefault === 'object') {
          Object.keys(moduleDefault).forEach(key => {
            const value = moduleDefault[key];
            if (typeof value === 'function' || typeof value === 'object') {
              llamaModule[key] = value;
            }
          });
        }
        
        // Add additional diagnostics for the initLlama function
        if (llamaModule.initLlama) {
          console.log('[LlamaModule] Successfully found initLlama in imported module');
        } else {
          console.error('[LlamaModule] initLlama not found in imported module');
        }
      } else {
        console.warn('[LlamaModule] llama.rn module loaded but is empty');
      }
    } else {
      console.log('[LlamaModule] llama.rn not available on this platform');
    }
  } catch (error) {
    console.error('[LlamaModule] Failed to load llama.rn module:', error instanceof Error ? error.message : String(error));
  } finally {
    moduleLoading = false;
  }
  
  // Set global flag for module availability
  (globalThis as any).__LLAMA_MODULE_UNAVAILABLE__ = !moduleAvailable;
  
  return llamaModule;
}

/**
 * Check if platform is supported for llama.rn
 */
export function isPlatformSupportedForLLM(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
} 