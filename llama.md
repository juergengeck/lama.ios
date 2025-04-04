# llama.rn Integration

## Overview

llama.rn provides local LLM inference capabilities in the application. It's implemented through several key components working together to handle model management, text generation, and chat functionality.

## Core Components

1. **LlamaModel** (src/models/ai/LlamaModel.ts):
   - Provides a clean wrapper around llama.rn's native functionality
   - Handles initialization, text generation, and resource cleanup
   - Exposes events for progress tracking and state changes
   - Uses native functions like `initLlama`, `loadLlamaModelInfo`, and completion methods

2. **LLMManager** (src/models/ai/LLMManager.ts):
   - Manages model metadata, storage, and identity relationships
   - Maintains a channel-based registry of available models
   - Handles model importing, loading/unloading, and diagnostics
   - Creates appropriate contact relationships for models

3. **AIAssistantModel** (src/models/AIAssistantModel.ts):
   - Coordinates user interactions with AI models via topics/chats
   - Creates topic rooms for AI conversations
   - Processes user messages and generates AI responses
   - Ensures messages are sent with appropriate AI identities

## Data Flow

When handling a user message:

1. User message is received in `AIAssistantModel.handleTopicMessage()`
2. Active model is identified through the LLMManager
3. LlamaModel is instantiated with the appropriate model path
4. Model is initialized with optimal parameters
5. The message is processed with parameters:
   ```javascript
   {
     input: userMessage,
     maxTokens: 500,
     temperature: 0.7,
     stopSequences: ['\n\n']
   }
   ```
6. The generated response is sent back to the topic with the AI's personId

## Model Metadata Structure (LLM Interface)

Models are stored with comprehensive metadata:

```typescript
interface LLM {
  $type$: 'LLM';
  name: string;
  modelType: 'local' | 'cloud';
  filename: string;
  personId?: string;         // Critical for message identity
  deleted: boolean;
  active: boolean;
  creator: string;
  created: number;
  modified: number;
  createdAt: string;
  lastUsed: string;
  usageCount: number;
  size: number;
  capabilities: Array<'chat' | 'inference'>;
  lastInitialized: number;
  
  // Model parameters
  temperature?: number;
  batchSize?: number;
  threads?: number;
  maxTokens?: number;
  contextSize?: number;
  mirostat?: number;
  topK?: number;
  topP?: number;
  
  // Optional properties
  architecture?: string;
  contextLength?: number;
  quantization?: string;
  checksum?: string;
  provider?: string;
  modelLoaded?: boolean;
  modelPath: string;
}
```

## Key API Parameters

When generating text with llama.rn, these parameters are used:

- **input**: The user message (prompt)
- **maxTokens**: Default 500, limits response length
- **temperature**: Default 0.7, controls randomness
- **stopTokens**: Sequences that stop generation
- **topP**: Default 1.0, controls token sampling diversity

The low-level configuration for model initialization includes:
```javascript
{
  model: cleanPath,       // Path to model file
  n_threads: 4,           // CPU threads to use
  n_ctx: 2048,            // Context window size
  n_batch: 512,           // Batch size for processing
  n_gpu_layers: 1         // GPU layer usage
}
```

## Response Structure

The generated results are returned in this format:

```typescript
{
  text: string;               // Generated response text
  tokens: number;             // Token count generated
  finishReason: string;       // Why generation stopped
  timing: {                   // Performance metrics
    startTime: number;
    endTime: number;
    elapsedTime: number;
    tokensPerSecond: number;
  };
  usage: {                    // Token usage statistics
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}
```

## Known Model Configuration

The application supports specific pre-configured models:

```javascript
const KNOWN_MODELS = [
    {
        id: 'tinyllama-1.1b',
        name: 'TinyLlama 1.1B',
        size: 1_017_611_264, // ~1GB
        parametersCount: 1_100_000_000,
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4,
        architecture: 'llama',
        version: '1.0.0',
        isLoaded: false,
        capabilities: ['chat', 'inference'],
        filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
        contextLength: 2048,
        quantization: 'Q4_K_M',
        downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf'
    },
    {
        id: 'deepseek-1.5b',
        name: 'DeepSeek Distilled 1.5B',
        size: 892_783_616, // ~850MB
        parametersCount: 1_500_000_000,
        temperature: 0.7,
        maxTokens: 4096,
        threads: 4,
        architecture: 'qwen2',
        version: '1.0.0',
        isLoaded: false,
        capabilities: ['chat', 'inference'],
        filename: 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
        contextLength: 4096,
        quantization: 'Q4_K_M',
        downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_K_M.gguf'
    }
];
``` 