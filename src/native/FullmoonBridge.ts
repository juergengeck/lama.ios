import { NativeModules, Platform } from 'react-native';

const { FullmoonModule } = NativeModules;

if (!FullmoonModule) {
  throw new Error(
    'Fullmoon native module not found. Make sure native dependencies are properly linked.'
  );
}

/**
 * Bridge interface for Fullmoon LLM integration
 */
export interface FullmoonConfig {
  threads: number;
  batchSize: number;
  temperature: number;
  modelPath: string;
}

export interface FullmoonResponse {
  text: string;
  tokens: number;
  timings: {
    start: number;
    end: number;
  };
}

export interface FullmoonError {
  code: string;
  message: string;
  details?: unknown;
}

/**
 * Native bridge implementation for Fullmoon
 */
export class FullmoonBridge {
  private config: FullmoonConfig;
  private isInitialized = false;

  constructor(config: FullmoonConfig) {
    this.config = config;
  }

  /**
   * Initialize the Fullmoon runtime
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;
    if (Platform.OS !== 'ios') throw new Error('Fullmoon is only supported on iOS');

    try {
      await FullmoonModule.initialize(this.config);
      this.isInitialized = true;
    } catch (err) {
      throw new Error(`Failed to initialize Fullmoon: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Generate chat completion
   */
  async chat(messages: { role: string; content: string }[]): Promise<FullmoonResponse> {
    if (!this.isInitialized) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      const startTime = Date.now();
      const result = await FullmoonModule.chat(messages);
      const endTime = Date.now();

      return {
        text: result.text,
        tokens: result.tokens,
        timings: {
          start: startTime,
          end: endTime
        }
      };
    } catch (err) {
      throw new Error(`Chat failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Generate summary
   */
  async summarize(messages: { role: string; content: string }[]): Promise<FullmoonResponse> {
    if (!this.isInitialized) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      const startTime = Date.now();
      const result = await FullmoonModule.summarize(messages);
      const endTime = Date.now();

      return {
        text: result.text,
        tokens: result.tokens,
        timings: {
          start: startTime,
          end: endTime
        }
      };
    } catch (err) {
      throw new Error(`Summary failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Update runtime configuration
   */
  async updateConfig(config: Partial<FullmoonConfig>): Promise<void> {
    this.config = {
      ...this.config,
      ...config
    };

    if (this.isInitialized) {
      await FullmoonModule.initialize(this.config);
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (!this.isInitialized) return;
    this.isInitialized = false;
  }
} 