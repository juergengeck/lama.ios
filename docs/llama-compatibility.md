# MLX Integration Guide

## Overview

This guide details our MLX-based implementation for local LLM inference. We use Apple's MLX framework for efficient on-device inference on Apple Silicon devices.

## Architecture

### Core Interfaces

```typescript
interface ModelConfig {
  contextSize?: number;
  batchSize?: number;
  useGPU?: boolean;
  memoryConfig?: {
    gpuCacheLimit?: number;
    memoryLimit?: number;
    relaxedMemoryLimit?: boolean;
  }
}

interface GenerationConfig {
  prompt: string;
  maxTokens: number;
  temperature?: number;
  topP?: number;
  stopTokens?: string[];
}

interface ModelInfo {
  name?: string;
  path: string;
  size: number;
  backend: 'mlx' | 'coreml';
  device: string;
  capabilities: string[];
  memoryStats?: MemoryStats;
}
```

### Generation Parameters

```typescript
interface GenerateParams {
  input: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopTokens?: string[];
  stream?: boolean;
}

interface GenerateResult {
  text: string;
  tokens: number;
  timings: {
    start: number;
    end: number;
    elapsed: number;
    tokensPerSecond: number;
  };
}
```

### Chat Format

```typescript
interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Format messages for model input
function formatMessages(messages: ChatMessage[]): string {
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
```

## Model Management

### Loading Models

```typescript
class MLXModel {
  constructor(modelPath: string, config: ModelConfig = {}) {
    this.modelPath = modelPath;
    this.config = {
      contextSize: 2048,
      batchSize: 512,
      useGPU: true,
      ...config
    };
  }

  async initialize(): Promise<void> {
    // Initialize MLX model with configuration
  }
}
```

### Memory Management

```typescript
interface MemoryStats {
  gpuMemory: number;
  gpuCache: number;
  peakMemory: number;
  gpuCacheLimit: number;
  memoryLimit: number;
}

class MLXModel {
  async getMemoryStats(): Promise<MemoryStats> {
    // Get current memory usage statistics
  }

  async cleanup(): Promise<void> {
    // Clean up resources
  }
}
```

## Performance Considerations

### Metal Acceleration

MLX automatically leverages Metal for GPU acceleration on Apple Silicon devices. The framework is optimized for:
- M1/M2/M3 chips
- Neural Engine
- Unified memory architecture

### Memory Usage

- GPU memory is managed automatically by MLX
- Memory limits can be configured per model
- Automatic cleanup on model destruction

## Error Handling

```typescript
class MLXError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

// Common error codes
const MLX_ERROR_CODES = {
  INITIALIZATION_FAILED: 'MLX_INIT_FAILED',
  GENERATION_FAILED: 'MLX_GEN_FAILED',
  OUT_OF_MEMORY: 'MLX_OOM',
  INVALID_CONFIG: 'MLX_CONFIG'
};
``` 