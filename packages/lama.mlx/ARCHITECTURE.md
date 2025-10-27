# Architecture Overview

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  React Native Application Layer                                 │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Chat UI Components                                         ││
│  │  - AIChat, ModelSelector, TopicAnalysis                     ││
│  └─────────────────────────────────────────────────────────────┘│
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────────┐
│  lama.core Handlers (Transport-Agnostic Business Logic)        │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  AIHandler - Chat, models, API key management               ││
│  │  TopicAnalysisHandler - Keywords, subjects, summaries       ││
│  └─────────────────────────────────────────────────────────────┘│
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────────┐
│  @lama/mlx Package (JavaScript Layer)                           │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  MLXLLMManager - Adapter for lama.core interface            ││
│  │  MLXModule - React Native bridge interface                  ││
│  └─────────────────────────────────────────────────────────────┘│
└────────────────────────┬────────────────────────────────────────┘
                         │ React Native Bridge
┌────────────────────────▼────────────────────────────────────────┐
│  Native iOS Layer (Swift)                                       │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  MLXBridgeModule (RCTEventEmitter)                          ││
│  │  - Exposes MLX to JavaScript via NativeModules              ││
│  │  - Emits streaming events                                   ││
│  └─────────────────────────────────────────────────────────────┘│
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  LLMEvaluator (@MainActor)                                  ││
│  │  - Model loading and lifecycle                              ││
│  │  - Streaming and non-streaming generation                   ││
│  └─────────────────────────────────────────────────────────────┘│
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────────┐
│  Apple MLX Framework                                            │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  MLX - Core framework (Metal-accelerated)                   ││
│  │  MLXLLM - Language model utilities                          ││
│  │  MLXLMCommon - Common LLM operations                        ││
│  │  Tokenizers - Text tokenization                             ││
│  └─────────────────────────────────────────────────────────────┘│
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────────┐
│  Apple Hardware                                                 │
│  - Apple Silicon (A-series, M-series)                           │
│  - Metal GPU acceleration                                       │
│  - Neural Engine (ANE)                                          │
└─────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

### React Native Layer

**MLXModule** (`src/MLXModule.ts`)
- JavaScript interface to native MLX implementation
- Event management for streaming
- Promise-based API for async operations
- Platform detection (iOS-only)

**MLXLLMManager** (`src/MLXLLMManager.ts`)
- Adapter implementing lama.core LLM Manager interface
- Bridges MLX to handler expectations
- Model lifecycle management
- Provides compatibility layer for cross-platform handlers

### Native iOS Layer

**MLXBridgeModule** (`ios/MLXBridgeModule.swift`)
- React Native module (RCTEventEmitter)
- Exposes methods to JavaScript:
  - `loadModel(modelId)` - Load a model
  - `chat(messages, modelId, stream, ...)` - Generate response
  - `getAvailableModels()` - List models
  - `unloadModel()` - Free memory
- Emits events:
  - `onMLXStreamChunk` - Streaming chunks
  - `onMLXComplete` - Generation complete
  - `onMLXError` - Errors
  - `onMLXLoadingProgress` - Download progress

**LLMEvaluator** (`ios/LLMEvaluator.swift`)
- Wraps MLX framework for LLM operations
- Model registry and configuration
- Streaming and non-streaming generation
- Memory management
- Token generation callbacks

## Data Flow

### Non-Streaming Chat

```
User Input
    ↓
React Component calls AIHandler.chat()
    ↓
AIHandler delegates to MLXLLMManager.chat()
    ↓
MLXLLMManager calls MLXModule.chat()
    ↓
JavaScript → Native Bridge (Promise)
    ↓
MLXBridgeModule.chat() in Swift
    ↓
LLMEvaluator.generate()
    ↓
MLX Framework processes tokens
    ↓
Complete response returned
    ↓
Promise resolves back to JavaScript
    ↓
AIHandler returns response
    ↓
UI displays result
```

### Streaming Chat

```
User Input
    ↓
React Component calls AIHandler.chat({ stream: true })
    ↓
AIHandler delegates to MLXLLMManager.chatWithAnalysis({ onStream })
    ↓
MLXLLMManager calls MLXModule.chat({ stream: true, onChunk })
    ↓
JavaScript → Native Bridge (Promise + Events)
    ↓
MLXBridgeModule.chat() in Swift
    ↓
LLMEvaluator.generateStreaming()
    ↓
MLX Framework generates tokens one by one
    ↓
For each token:
    LLMEvaluator → onChunk callback
        ↓
    MLXBridgeModule emits "onMLXStreamChunk" event
        ↓
    JavaScript receives event via NativeEventEmitter
        ↓
    MLXModule onChunk callback
        ↓
    MLXLLMManager onStream callback
        ↓
    AIHandler eventSender.send('ai:stream-chunk')
        ↓
    UI updates with partial response
    ↓
When complete:
    MLXBridgeModule emits "onMLXComplete" event
        ↓
    Promise resolves
        ↓
    UI shows final response
```

## Model Loading Flow

```
loadModel(modelId)
    ↓
Check if model already loaded
    ↓
NO → Download model from HuggingFace (~2GB)
    ↓
Progress events emitted during download
    ↓
Model cached locally
    ↓
Load into memory
    ↓
Configure GPU cache (20 MB)
    ↓
Initialize tokenizer
    ↓
Model ready for inference
```

## Memory Management

### Model Lifecycle

1. **Unloaded** - No model in memory
2. **Loading** - Downloading/initializing
3. **Loaded** - Ready for inference (~2-3GB RAM)
4. **Generating** - Actively processing tokens
5. **Idle** - Loaded but not generating
6. **Unloading** - Freeing memory

### Memory Optimization

- Models are lazy-loaded (not loaded until needed)
- Only one model loaded at a time
- Explicit `unloadModel()` to free memory
- GPU cache limited to 20 MB
- Token generation uses streaming to minimize peak memory

## Threading Model

### JavaScript Thread
- UI updates
- Event handling
- State management

### Native Main Thread (@MainActor)
- All Swift code runs on main thread
- LLMEvaluator operations
- Model loading/unloading
- UI-safe callbacks

### Metal GPU Threads
- MLX framework manages GPU threads
- Token generation happens on GPU
- Parallel processing via Metal

## Error Handling

### JavaScript Layer
```typescript
try {
  const response = await MLXModule.chat({ messages });
} catch (error) {
  // Handle bridge errors
}
```

### Native Layer
```swift
do {
  let response = try await evaluator.generate(messages)
  resolver(["response": response])
} catch {
  rejecter("CHAT_ERROR", error.localizedDescription, error)
}
```

### Streaming Errors
- Errors emitted via `onMLXError` event
- Promise also rejects
- Both paths handled for reliability

## Security & Privacy

### Data Flow
- All processing on-device
- No network requests during inference
- Models downloaded once, cached locally
- User data never leaves device

### Storage
- Models stored in app's cache directory
- Automatically managed by iOS
- Can be cleared to free space

## Performance Characteristics

### Inference Speed (tokens/second)
- iPhone 15 Pro: 30-40
- iPhone 14 Pro: 25-35
- iPhone 13 Pro: 20-30
- iPhone 12: 15-25

### Latency
- First token: 200-500ms
- Subsequent tokens: 25-50ms each
- Model loading: 2-5 seconds (cached)

### Resource Usage
- RAM: 2-3 GB during inference
- GPU: High utilization during generation
- Battery: ~1% per minute of continuous inference
- Storage: 2 GB per model

## Integration Points

### lama.core Handlers
- Implement standard LLM Manager interface
- Compatible with AIHandler and TopicAnalysisHandler
- Same API works with other LLM backends (Claude, OpenAI, etc.)

### AppModel
- Initialize MLXLLMManager during app init
- Inject into handlers
- Manage lifecycle

### UI Components
- Access via AppModel
- Use handlers for high-level operations
- Direct MLXModule access for low-level control

## Future Enhancements

### Planned Features
- Multi-model support (load multiple models)
- Model quantization options (8-bit, 4-bit)
- Custom model loading (user-provided models)
- Fine-tuning support
- Prompt caching
- Token streaming optimization

### API Evolution
- Backward compatible changes only
- Version semantic versioning
- Deprecation warnings for breaking changes

## Testing Strategy

### Unit Tests
- TypeScript: Jest tests for MLXModule and MLXLLMManager
- Swift: XCTest for LLMEvaluator and MLXBridgeModule

### Integration Tests
- End-to-end chat flow
- Streaming correctness
- Model switching
- Error scenarios

### Performance Tests
- Token generation speed
- Memory usage profiling
- Battery impact measurement
- Thermal throttling behavior
