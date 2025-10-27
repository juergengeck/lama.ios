# @lama/mlx

Apple MLX Framework integration for on-device LLM inference on iOS.

## Overview

`@lama/mlx` provides seamless integration between React Native and Apple's MLX framework, enabling privacy-first, offline-capable LLM inference directly on iOS devices.

## Key Features

- **Privacy-First**: All AI processing on-device, no data sent to servers
- **Offline Capable**: Works without internet or cellular connection
- **Low Latency**: Instant responses using Apple Silicon/Metal acceleration
- **Zero API Costs**: No external API fees
- **Battery Optimized**: Apple's Metal framework is power-efficient
- **Streaming Support**: Real-time token-by-token response generation

## Supported Models

- **LLaMA 3.2 3B** (4-bit quantized) - Recommended for most use cases
- **Phi-2** (4-bit quantized) - Fast and lightweight
- **Qwen 2.5** (4-bit quantized) - Multilingual support

All models run efficiently on iPhone 12 and newer devices.

## Installation

```bash
npm install @lama/mlx
```

### iOS Setup

Add MLX dependencies to your `Podfile`:

```ruby
# MLX Framework for on-device AI
pod 'MLX', :git => 'https://github.com/ml-explore/mlx-swift', :branch => 'main'
pod 'MLXLLM', :git => 'https://github.com/ml-explore/mlx-swift-examples', :branch => 'main'
```

Then run:

```bash
cd ios && pod install
```

## Usage

### Basic Chat

```typescript
import { MLXModule } from '@lama/mlx';

// Load model (first time downloads ~2GB)
await MLXModule.loadModel('llama-3.2-3b');

// Chat without streaming
const response = await MLXModule.chat({
  messages: [
    { role: 'system', content: 'You are a helpful assistant.' },
    { role: 'user', content: 'What is the capital of France?' }
  ],
  modelId: 'llama-3.2-3b'
});

console.log(response); // "The capital of France is Paris."
```

### Streaming Chat

```typescript
import { MLXModule } from '@lama/mlx';

await MLXModule.chat({
  messages: [
    { role: 'system', content: 'You are a helpful assistant.' },
    { role: 'user', content: 'Tell me a story about space.' }
  ],
  modelId: 'llama-3.2-3b',
  stream: true,
  onChunk: (chunk) => {
    console.log('Token:', chunk);
    // Update UI with partial response
  },
  onComplete: (fullResponse) => {
    console.log('Complete:', fullResponse);
  },
  onError: (error) => {
    console.error('Error:', error);
  }
});
```

### Integration with lama.core Handlers

```typescript
import { MLXLLMManager } from '@lama/mlx';
import { AIHandler } from '@lama/core/handlers/AIHandler';

// Create MLX LLM Manager
const mlxManager = new MLXLLMManager();
await mlxManager.init();

// Initialize AI Handler with MLX backend
const aiHandler = new AIHandler(
  mlxManager,
  aiAssistantModel,
  topicModel,
  nodeOneCore
);

// Use handler for chat
const result = await aiHandler.chat({
  messages: [
    { role: 'user', content: 'Hello!' }
  ],
  stream: true,
  topicId: 'some-topic-id'
}, eventSender);
```

## API Reference

### MLXModule

#### `loadModel(modelId: string): Promise<void>`

Load a specific model. Downloads on first use (~2GB).

**Parameters:**
- `modelId`: Model identifier ('llama-3.2-3b', 'phi-2', 'qwen-2.5')

#### `chat(options: MLXChatOptions): Promise<string>`

Generate a response from the model.

**Options:**
- `messages`: Array of message objects with `role` and `content`
- `modelId`: (optional) Model to use, defaults to currently loaded model
- `stream`: (optional) Enable streaming, defaults to false
- `onChunk`: (optional) Callback for streaming chunks
- `onComplete`: (optional) Callback when streaming completes
- `onError`: (optional) Callback for errors

#### `getAvailableModels(): ModelInfo[]`

Get list of available models.

**Returns:**
Array of model info objects with `id`, `name`, and `provider`.

### MLXLLMManager

Adapter class that implements the LLMManager interface expected by lama.core handlers.

#### `init(): Promise<void>`

Initialize the manager and load default model.

#### `chat(messages, modelId?): Promise<string>`

Non-streaming chat interface.

#### `chatWithAnalysis(messages, modelId?, options?): Promise<{response: string; analysis?: any}>`

Chat with optional streaming support via `onStream` callback.

#### `getAvailableModels(): ModelInfo[]`

Get available models.

#### `setDefaultModel(modelId: string): Promise<void>`

Change the default model.

## Performance Notes

### Model Download Sizes
- LLaMA 3.2 3B (4-bit): ~2.1 GB
- Phi-2 (4-bit): ~1.7 GB
- Qwen 2.5 (4-bit): ~2.0 GB

Models are cached locally after first download.

### Inference Speed
- iPhone 15 Pro: ~30-40 tokens/sec
- iPhone 14 Pro: ~25-35 tokens/sec
- iPhone 13 Pro: ~20-30 tokens/sec

### Memory Usage
- Typical: 2-3 GB RAM during inference
- Recommended: 6GB+ total device RAM

## Privacy & Security

All model inference happens on-device:
- No data sent to external servers
- No API keys required
- Works completely offline
- User data never leaves the device

## License

MIT
