import { Platform } from 'react-native';
import {
  AICapability,
  AIProvider,
  GenerateParams,
  GenerateResult,
  ModelState,
} from './types';
import CoreMLBridge, { CoreMLEvents } from '../../native/CoreMLBridge';

interface CoreMLConfig {
  contextSize?: number;
  batchSize?: number;
  memoryLimit?: number;
}

/**
 * CoreML-based model implementation
 * Provides direct native CoreML integration for iOS devices
 */
export class CoreMLModel implements AIProvider {
  name: string = 'CoreML';
  private modelPath: string;
  private state: ModelState = 'loading';
  private config: CoreMLConfig;

  capabilities: AICapability = {
    isAvailable: Platform.OS === 'ios',
    requiresNetwork: false,
    maxContextSize: 4096,
    supportsStreaming: true,
  };

  constructor(modelPath: string, config?: CoreMLConfig) {
    this.modelPath = modelPath;
    this.config = {
      contextSize: 4096,
      batchSize: 1,
      memoryLimit: 0, // 0 means no limit
      ...config
    };
  }

  async initialize(): Promise<void> {
    if (!this.capabilities.isAvailable) {
      throw new Error('CoreML is only available on iOS devices');
    }

    try {
      const modelInfo = await CoreMLBridge.initializeModel(this.modelPath, {
        contextSize: this.config.contextSize,
        batchSize: this.config.batchSize,
        memoryLimit: this.config.memoryLimit
      });

      // Update capabilities based on model info
      if (modelInfo.contextSize) {
        this.capabilities.maxContextSize = modelInfo.contextSize;
      }
      
      this.state = 'ready';
    } catch (error: unknown) {
      this.state = 'error';
      throw error;
    }
  }

  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (this.state !== 'ready') {
      throw new Error('Model is not ready');
    }

    this.state = 'generating';
    try {
      const startTime = Date.now() / 1000;
      
      let result: string;
      let tokenCount = 0;

      if (params.stream) {
        return new Promise<GenerateResult>((resolve, reject) => {
          const tokens: string[] = [];
          
          const subscription = CoreMLEvents.addListener('onToken', (event: { token: string }) => {
            tokens.push(event.token);
            tokenCount++;
          });

          CoreMLBridge.generateStream({
            prompt: params.input,
            maxTokens: params.maxTokens || 2048,
            temperature: params.temperature || 0.7,
            topP: params.topP || 0.9,
            stopTokens: params.stopTokens || [],
          }).then(() => {
            subscription.remove();
            const endTime = Date.now() / 1000;
            const elapsed = endTime - startTime;

            this.state = 'ready';
            resolve({
              text: tokens.join(''),
              tokens: tokenCount,
              timings: {
                start: startTime,
                end: endTime,
                elapsed,
                tokensPerSecond: tokenCount / elapsed,
              },
            });
          }).catch((error: unknown) => {
            subscription.remove();
            this.state = 'error';
            reject(error);
          });
        });
      } else {
        const response = await CoreMLBridge.generate({
          prompt: params.input,
          maxTokens: params.maxTokens || 2048,
          temperature: params.temperature || 0.7,
          topP: params.topP || 0.9,
          stopTokens: params.stopTokens || [],
        });

        const endTime = Date.now() / 1000;
        const elapsed = endTime - startTime;

        this.state = 'ready';
        return {
          text: response.text,
          tokens: response.tokens,
          timings: {
            start: startTime,
            end: endTime,
            elapsed,
            tokensPerSecond: response.tokens / elapsed,
          },
        };
      }
    } catch (error: unknown) {
      this.state = 'error';
      throw error;
    }
  }

  async loadSession(sessionPath: string): Promise<void> {
    await CoreMLBridge.loadSession(sessionPath);
  }

  async saveSession(sessionPath: string): Promise<void> {
    await CoreMLBridge.saveSession(sessionPath);
  }

  async cleanup(): Promise<void> {
    await CoreMLBridge.cleanup();
  }
} 