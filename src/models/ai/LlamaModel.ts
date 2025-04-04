import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent, ModelInfo } from './types';
import { initLlama, LlamaContext, loadLlamaModelInfo, type ContextParams, type TokenData, type CompletionParams, type CompletionResult } from 'llama.rn';
import * as FileSystem from 'expo-file-system';
import React from 'react';
import * as llama from 'llama.rn';

// Runtime properties that might be present but not in TypeScript definition
interface LlamaContextRuntime {
  id?: number;
  gpu?: boolean;
  reasonNoGPU?: string;
  model?: {
    architecture?: string;
  };
}

export interface LlamaRNModel {
  getModelInfo(): Promise<ModelInfo>;
  complete(params: GenerateParams): Promise<GenerateResult>;
  destroy(): Promise<void>;
}

/**
 * Clean implementation for local LLM inference using llama.rn
 * Provides high-level interface while maintaining direct access to native features
 */
export class LlamaModel implements LlamaRNModel {
  private modelPath: string;
  private model: LlamaContext | null = null;
  private state: ModelState = 'loading';
  private gpuEnabled: boolean = false;
  private gpuReason?: string;
  private isInitialized: boolean = false;
  private modelLoaded: boolean = false;
  private contextSize: number = 2048;

  /**
   * Event emitted during text generation
   */
  public readonly onProgress = new OEvent<(event: GenerationProgressEvent) => void>();

  /**
   * Event emitted when model state changes
   */
  public readonly onStateChange = new OEvent<(event: ModelStateEvent) => void>();

  /**
   * Event emitted during model loading
   */
  public readonly onLoadProgress = new OEvent<(event: { progress: number }) => void>();

  constructor(modelPath: string) {
    console.log(`[LlamaModel] Constructor called with model path: ${modelPath}`);
    this.modelPath = modelPath;
  }

  /**
   * Get current model path
   */
  get currentModelPath(): string {
    return this.modelPath;
  }

  /**
   * Get current model state
   */
  get currentState(): ModelState {
    return this.state;
  }

  /**
   * Get GPU acceleration status
   */
  get isGPUEnabled(): boolean {
    return this.gpuEnabled;
  }

  /**
   * Get reason why GPU is not available (if any)
   */
  get gpuDisabledReason(): string | undefined {
    return this.gpuReason;
  }

  /**
   * Initialize the model with optimal defaults
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.log('[LlamaModel] Already initialized, skipping');
      return;
    }
    
    console.log('[LlamaModel] Initializing LlamaModel');
    
    try {
      // First verify that the model file exists and is accessible
      console.log(`[LlamaModel] Checking if model file exists at: ${this.modelPath}`);
      const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
      
      if (!fileInfo.exists) {
        console.error(`[LlamaModel] CRITICAL ERROR: Model file does not exist at path: ${this.modelPath}`);
        throw new Error(`Model file does not exist at path: ${this.modelPath}`);
      }
      
      console.log(`[LlamaModel] Model file exists. Size: ${fileInfo.size} bytes`);
      
      // Verify the file is actually readable by reading a small portion
      try {
        const testRead = await FileSystem.readAsStringAsync(this.modelPath, {
          encoding: FileSystem.EncodingType.Base64,
          length: 16, // Just read first 16 bytes to verify access
          position: 0
        });
        console.log('[LlamaModel] File read test successful');
      } catch (readError) {
        console.error('[LlamaModel] ERROR: Cannot read model file:', readError);
        throw new Error(`Cannot read model file: ${readError}`);
      }
      
      // Initialize llama bindings
      console.log('[LlamaModel] Initializing llama.rn module');
      
      // Verify the initLlama function exists and is callable
      if (typeof llama.initLlama !== 'function') {
        console.error('[LlamaModel] CRITICAL ERROR: llama.initLlama is not a function');
        console.error('[LlamaModel] Available functions:', Object.keys(llama).join(', '));
        throw new Error('llama.initLlama is not available');
      }
      
      // Call the initLlama function with proper parameters
      console.log('[LlamaModel] Calling llama.initLlama() with model path:', this.modelPath);
      
      // Create parameters object with explicit values
      const initParams = {
        model: this.modelPath,
        n_ctx: this.contextSize,
        n_threads: 4,
        n_batch: 512
      };
      
      // Log exact parameter structure for debugging
      console.log('[LlamaModel] initLlama parameters:', JSON.stringify(initParams));
      
      // Use explicit try/catch for the initLlama call
      let llamaContext: LlamaContext;
      try {
        llamaContext = await llama.initLlama(initParams);
      } catch (initError) {
        console.error('[LlamaModel] Failed to initialize LlamaContext:', initError);
        throw new Error(`Failed to initialize LlamaContext: ${initError}`);
      }
      
      // Verify llamaContext is not undefined
      if (!llamaContext) {
        console.error('[LlamaModel] CRITICAL ERROR: initLlama returned undefined');
        throw new Error('initLlama returned undefined');
      }
      
      // Store the LlamaContext
      this.model = llamaContext;
      
      // Debug the LlamaContext properties
      console.log('[LlamaModel] LlamaContext properties:', Object.keys(llamaContext));
      
      // Check for specific model properties
      if (!llamaContext.completion || typeof llamaContext.completion !== 'function') {
        console.error('[LlamaModel] LlamaContext missing completion method');
        throw new Error('Invalid LlamaContext: missing completion method');
      }
      
      // Set GPU status and reason
      this.gpuEnabled = !!llamaContext.gpu;
      this.gpuReason = llamaContext.reasonNoGPU;
      
      console.log('[LlamaModel] LlamaContext created successfully:', {
        id: llamaContext.id,
        gpu: llamaContext.gpu,
        model: llamaContext.model?.architecture || 'unknown'
      });
      
      this.modelLoaded = true;
      this.isInitialized = true;
      this.state = 'ready';
      
      console.log('[LlamaModel] Initialization complete');
    } catch (error) {
      console.error('[LlamaModel] Error during initialization:', error);
      
      // Additional diagnostic information
      console.error('[LlamaModel] Model Path:', this.modelPath);
      console.error('[LlamaModel] llama.rn available functions:', Object.keys(llama).join(', '));
      
      this.state = 'error';
      throw new Error(`Failed to initialize LlamaModel: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    console.log('[LlamaModel] Cleaning up resources');
    
    if (!this.isInitialized || this.model === null) {
      console.log('[LlamaModel] No resources to clean up');
      return;
    }
    
    try {
      console.log(`[LlamaModel] Releasing LlamaContext with ID: ${this.model.id}`);
      await this.model.release();
      console.log('[LlamaModel] LlamaContext released successfully');
      
      this.model = null;
      this.modelLoaded = false;
      this.isInitialized = false;
      this.state = 'loading';
    } catch (error) {
      console.error('[LlamaModel] Error cleaning up resources:', error);
    }
  }

  /**
   * Get comprehensive status information
   */
  getStatus(): {
    state: ModelState;
    isInitialized: boolean;
    modelPath: string;
    gpuEnabled: boolean;
    gpuReason?: string;
  } {
    return {
      state: this.state,
      isInitialized: this.model !== null,
      modelPath: this.modelPath,
      gpuEnabled: this.gpuEnabled,
      gpuReason: this.gpuReason
    };
  }

  /**
   * Get basic model information using loadLlamaModelInfo
   */
  async getModelInfo(): Promise<ModelInfo> {
    try {
      // Clean up path - handle both file:// and file: prefixes
      const cleanPath = this.modelPath.replace(/^file:\/\/|^file:/i, '');
      
      // Use the loadLlamaModelInfo function from llama.rn
      const modelInfo = await loadLlamaModelInfo(cleanPath);
      
      // Extract filename from path
      const filename = this.modelPath.split('/').pop() || '';
      
      // Get file size if available
      let fileSize = 0;
      try {
        const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
        if (fileInfo.exists && fileInfo.size) {
          fileSize = fileInfo.size;
        }
      } catch (e) {
        console.warn('[LlamaModel] Failed to get file size:', e);
      }
      
      // Parse quantization from filename if not available in modelInfo
      let quantization = modelInfo.quantization || 'unknown';
      if (quantization === 'unknown' && filename.includes('.')) {
        const parts = filename.split('.');
        for (const part of parts) {
          if (part.startsWith('Q') && (part.includes('_K_') || part.includes('_0'))) {
            quantization = part;
            break;
          }
        }
      }
      
      // Determine architecture if not properly detected
      let architecture = modelInfo.architecture;
      if (!architecture || architecture === 'unknown') {
        // Try to detect from filename
        const lowerName = filename.toLowerCase();
        if (lowerName.includes('llama')) {
          architecture = 'llama';
        } else if (lowerName.includes('mistral')) {
          architecture = 'mistral';
        } else if (lowerName.includes('deepseek')) {
          architecture = 'deepseek';
        } else if (lowerName.includes('qwen')) {
          architecture = 'qwen';
        } else {
          architecture = 'unknown';
        }
      }
      
      console.log('[LlamaModel] Model info loaded:', {
        name: filename,
        architecture,
        parameters: modelInfo.parameters,
        contextLength: modelInfo.contextLength,
        quantization,
        size: fileSize
      });
      
      return {
        name: filename,
        path: this.modelPath,
        size: fileSize,
        architecture: architecture,
        contextLength: modelInfo.contextLength,
        parameters: modelInfo.parameters,
        quantization: quantization
      };
    } catch (error) {
      console.error('[LlamaModel] Failed to get model info:', error);
      // Return basic info if detailed info is not available
      return {
        name: this.modelPath.split('/').pop() || '',
        path: this.modelPath,
        size: 0,
        architecture: 'unknown',
        contextLength: 2048,
        parameters: 0,
        quantization: 'unknown'
      };
    }
  }

  /**
   * Generate text using the model
   */
  async complete(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized || !this.modelLoaded) {
      console.error('[LlamaModel] Model not initialized, cannot complete');
      throw new Error('Model not initialized');
    }
    
    if (!this.model) {
      console.error('[LlamaModel] Model object is null despite initialized flag being true');
      throw new Error('Invalid model state: model object is null');
    }
    
    // Check if the completion function is available
    if (!this.model.completion || typeof this.model.completion !== 'function') {
      console.error('[LlamaModel] Model missing completion method');
      throw new Error('Invalid model state: missing completion method');
    }
    
    console.log(`[LlamaModel] Starting completion for input: "${params.input.substring(0, 50)}${params.input.length > 50 ? '...' : ''}"`);
    
    const startTime = Date.now();
    
    try {
      // Defaults for generation parameters
      const maxTokens = params.maxTokens || 500;
      const temperature = params.temperature || 0.7;
      const topP = params.topP || 0.9;
      const stopTokens = params.stopTokens || ['\n\n'];
      
      console.log(`[LlamaModel] Generating with parameters:`, {
        maxTokens,
        temperature,
        topP,
        stopTokens: stopTokens.join(', '),
        inputLength: params.input.length
      });
      
      // Create explicit completion parameters
      const completionParams: CompletionParams = {
        n_predict: maxTokens,
        temperature,
        top_p: topP,
        stop: stopTokens,
        prompt: params.input
      };
      
      // Call the completion method on the LlamaContext instance
      console.log('[LlamaModel] Calling completion method with params:', JSON.stringify({
        ...completionParams,
        prompt: completionParams.prompt.substring(0, 50) + (completionParams.prompt.length > 50 ? '...' : '')
      }));
      
      const result = await this.model.completion(completionParams);
      
      if (!result) {
        console.error('[LlamaModel] Completion returned null or undefined result');
        throw new Error('Completion returned null or undefined result');
      }
      
      console.log('[LlamaModel] Result type:', typeof result);
      console.log('[LlamaModel] Result properties:', Object.keys(result));
      
      const endTime = Date.now();
      const elapsedTime = (endTime - startTime) / 1000; // in seconds
      
      // Safely extract token counts with fallbacks
      const tokensGenerated = result.tokens_predicted || 0;
      const tokensEvaluated = result.tokens_evaluated || 0;
      
      console.log(`[LlamaModel] Generation complete in ${elapsedTime.toFixed(2)}s. Generated ${tokensGenerated} tokens.`);
      console.log(`[LlamaModel] Generated text: "${result.content.substring(0, 100)}${result.content.length > 100 ? '...' : ''}"`);
      
      const tokensPerSecond = tokensGenerated / elapsedTime;
      
      return {
        text: result.content,
        tokens: tokensGenerated,
        finishReason: result.stop_reason === 0 ? 'length' : 'stop',
        timing: {
          startTime,
          endTime,
          elapsedTime,
          tokensPerSecond
        },
        usage: {
          promptTokens: tokensEvaluated,
          completionTokens: tokensGenerated,
          totalTokens: tokensEvaluated + tokensGenerated
        }
      };
    } catch (error) {
      console.error('[LlamaModel] Error during text generation:', error);
      console.error('[LlamaModel] Model state:', {
        isInitialized: this.isInitialized,
        modelLoaded: this.modelLoaded,
        hasModel: !!this.model,
        modelProperties: this.model ? Object.keys(this.model) : []
      });
      throw new Error(`Text generation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Clean up resources (alias for cleanup)
   */
  async destroy(): Promise<void> {
    await this.cleanup();
  }

  private setState(state: ModelState, error?: string): void {
    this.state = state;
    this.onStateChange.emit({ state, error });
  }
} 