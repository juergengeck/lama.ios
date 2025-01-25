import { ExpoFullmoon } from '../ExpoFullmoon';
import { FullmoonError, FullmoonErrorCode } from '../errors/FullmoonError';
import { LlamaAdapter, ChatMessage } from '../adapters/LlamaAdapter';

jest.mock('expo-modules-core', () => ({
  requireNativeModule: () => ({
    initialize: jest.fn(),
    generate: jest.fn(),
    tokenize: jest.fn(),
    detokenize: jest.fn(),
    loadState: jest.fn(),
    saveState: jest.fn(),
    stopGeneration: jest.fn(),
    cleanup: jest.fn(),
    purgeCache: jest.fn(),
    checkMetalSupport: jest.fn()
  })
}));

describe('ExpoFullmoon', () => {
  let fullmoon: ExpoFullmoon;
  
  beforeEach(() => {
    fullmoon = new ExpoFullmoon();
  });
  
  afterEach(() => {
    jest.clearAllMocks();
  });
  
  describe('initialization', () => {
    it('initializes with default values', async () => {
      const config = { modelPath: '/path/to/model' };
      await fullmoon.initialize(config);
      
      expect(fullmoon['ExpoFullmoonModule'].initialize).toHaveBeenCalledWith({
        modelPath: '/path/to/model',
        nGpuLayers: 0,
        threads: 4,
        batchSize: 512
      });
    });
    
    it('handles initialization errors', async () => {
      const error = new Error('Failed to load model');
      fullmoon['ExpoFullmoonModule'].initialize.mockRejectedValue(error);
      
      await expect(fullmoon.initialize({ modelPath: '/invalid/path' }))
        .rejects
        .toThrow(FullmoonError);
    });
  });
  
  describe('text generation', () => {
    beforeEach(async () => {
      await fullmoon.initialize({ modelPath: '/path/to/model' });
    });
    
    it('generates text with default parameters', async () => {
      const mockResult = {
        text: 'Generated text',
        tokens: [1, 2, 3],
        timings: { start: 0, end: 1 }
      };
      
      fullmoon['ExpoFullmoonModule'].generate.mockResolvedValue(mockResult);
      
      const result = await fullmoon.generate({ input: 'Hello' });
      
      expect(result).toEqual(mockResult);
      expect(fullmoon['ExpoFullmoonModule'].generate).toHaveBeenCalledWith({
        input: 'Hello',
        maxTokens: 128,
        temperature: 0.8,
        topP: 0.95,
        stream: false,
        onToken: undefined
      });
    });
    
    it('handles generation errors', async () => {
      const error = new Error('Generation failed');
      fullmoon['ExpoFullmoonModule'].generate.mockRejectedValue(error);
      
      await expect(fullmoon.generate({ input: 'Hello' }))
        .rejects
        .toThrow(FullmoonError);
    });
  });
});

describe('LlamaAdapter', () => {
  let adapter: LlamaAdapter;
  
  beforeEach(() => {
    adapter = new LlamaAdapter({
      model: '/path/to/model',
      n_gpu_layers: 0
    });
  });
  
  it('formats chat messages correctly', async () => {
    const messages: ChatMessage[] = [
      { role: 'system' as const, content: 'You are helpful.' },
      { role: 'user' as const, content: 'Hi!' },
      { role: 'assistant' as const, content: 'Hello!' }
    ];
    
    const result = await adapter.completion({ messages });
    
    expect(adapter['fullmoon']['ExpoFullmoonModule'].generate)
      .toHaveBeenCalledWith(expect.objectContaining({
        input: expect.stringContaining('<<SYS>>You are helpful.<</SYS>>')
      }));
  });
  
  it('handles completion errors', async () => {
    adapter['fullmoon']['ExpoFullmoonModule'].generate
      .mockRejectedValue(new Error('Generation failed'));
    
    await expect(adapter.completion({ prompt: 'Hello' }))
      .rejects
      .toThrow(FullmoonError);
  });
  
  it('tracks token generation speed', async () => {
    const mockResult = {
      text: 'Generated text',
      tokens: [1, 2, 3],
      timings: { start: 0, end: 1 }
    };
    
    adapter['fullmoon']['ExpoFullmoonModule'].generate
      .mockResolvedValue(mockResult);
    
    const result = await adapter.completion({
      prompt: 'Hello',
      temperature: 0.7
    });
    
    expect(result.timings).toBeDefined();
    expect(result.timings.predicted_per_second).toBeGreaterThan(0);
  });
});

describe('Error Handling', () => {
  it('converts native errors correctly', () => {
    const nativeError = {
      code: 'model_load_failed',
      message: 'Failed to load model'
    };
    
    const error = FullmoonError.fromNativeError(nativeError);
    
    expect(error).toBeInstanceOf(FullmoonError);
    expect(error.code).toBe(FullmoonErrorCode.MODEL_LOAD_FAILED);
    expect(error.message).toBe('Failed to load model');
  });
  
  it('handles unknown error codes', () => {
    const nativeError = {
      code: 'unknown_error',
      message: 'Something went wrong'
    };
    
    const error = FullmoonError.fromNativeError(nativeError);
    
    expect(error).toBeInstanceOf(FullmoonError);
    expect(error.code).toBe(FullmoonErrorCode.GENERATION_FAILED);
  });
}); 