import { ExpoFullmoon } from '../ExpoFullmoon';
import { FullmoonError, FullmoonErrorCode } from '../errors/FullmoonError';

/**
 * llama.rn compatible configuration
 */
export interface LlamaConfig {
  model: string;
  use_mlock?: boolean;
  n_ctx?: number;
  n_gpu_layers?: number;
  embedding?: boolean;
  grammar?: string;
}

/**
 * llama.rn compatible chat message
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * llama.rn compatible completion parameters
 */
export interface CompletionParams {
  prompt?: string;
  messages?: ChatMessage[];
  temperature?: number;
  top_p?: number;
  top_k?: number;
  n_predict?: number;
  stop?: string[];
  stream?: boolean;
  grammar?: string;
}

/**
 * llama.rn compatible completion result
 */
export interface CompletionResult {
  text: string;
  tokens: number[];
  timings: {
    predicted_ms: number;
    predicted_n: number;
    predicted_per_second: number;
  };
}

/**
 * llama.rn compatible completion callback
 */
export type CompletionCallback = (token: string) => void;

/**
 * Adapter class to provide llama.rn compatibility
 */
export class LlamaAdapter {
  private fullmoon: ExpoFullmoon;
  private config: LlamaConfig;
  private startTime: number = 0;
  private tokenCount: number = 0;

  constructor(config: LlamaConfig) {
    this.config = config;
    this.fullmoon = new ExpoFullmoon();
  }

  /**
   * Initialize the model
   */
  async initialize(): Promise<void> {
    try {
      await this.fullmoon.initialize({
        modelPath: this.config.model,
        nGpuLayers: this.config.n_gpu_layers || 0,
        threads: 4,
        batchSize: 512
      });
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Generate completion
   */
  async completion(
    params: CompletionParams,
    callback?: CompletionCallback
  ): Promise<CompletionResult> {
    try {
      this.startTime = Date.now();
      this.tokenCount = 0;

      const input = params.prompt || this.formatMessages(params.messages || []);
      const result = await this.fullmoon.generate({
        input,
        maxTokens: params.n_predict || 128,
        temperature: params.temperature || 0.8,
        topP: params.top_p || 0.95,
        stopTokens: params.stop,
        stream: params.stream || false
      }, callback ? (token: string) => {
        this.tokenCount++;
        callback(token);
      } : undefined);

      const endTime = Date.now();
      const elapsed = endTime - this.startTime;

      return {
        text: result.text,
        tokens: result.tokens,
        timings: {
          predicted_ms: elapsed,
          predicted_n: this.tokenCount,
          predicted_per_second: (this.tokenCount / elapsed) * 1000
        }
      };
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Tokenize text
   */
  async tokenize(content: string): Promise<number[]> {
    try {
      return await this.fullmoon.tokenize(content);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Detokenize tokens
   */
  async detokenize(tokens: number[]): Promise<string> {
    try {
      return await this.fullmoon.detokenize(tokens);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Load session state
   */
  async loadSession(path: string): Promise<void> {
    try {
      const state = await this.fullmoon.loadState(path);
      if (!state) {
        throw new FullmoonError(
          FullmoonErrorCode.INVALID_STATE,
          'Failed to load session state',
          { path }
        );
      }
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Save session state
   */
  async saveSession(path: string): Promise<void> {
    try {
      await this.fullmoon.saveState(path);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Stop completion
   */
  stopCompletion(): void {
    this.fullmoon.stopGeneration();
  }

  /**
   * Release resources
   */
  release(): void {
    this.fullmoon.cleanup();
  }

  /**
   * Format chat messages into prompt
   */
  private formatMessages(messages: ChatMessage[]): string {
    return messages.map(msg => {
      switch (msg.role) {
        case 'system':
          return `[INST] <<SYS>>${msg.content}<</SYS>>\n\n`;
        case 'user':
          return `[INST] ${msg.content} [/INST]\n`;
        case 'assistant':
          return `${msg.content}\n`;
      }
    }).join('');
  }
} 