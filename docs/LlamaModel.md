# MLXModel

The `MLXModel` class provides a clean interface for local LLM inference using Apple's MLX framework. It handles model initialization, state management, text generation, and Metal acceleration.

## Features

- Efficient on-device inference
- Automatic Metal acceleration
- Memory optimization
- State management
- Progress tracking

## Usage

```typescript
const model = new MLXModel('/path/to/model.bin', {
  contextSize: 2048,
  batchSize: 512,
  useGPU: true
});

await model.initialize();

const result = await model.generate({
  input: 'Hello, how are you?',
  maxTokens: 100,
  temperature: 0.7
});
```

## Events

The model emits events for:
- Generation progress
- State changes
- Load progress
- Memory pressure

## Integration

The `MLXModel` works with `LLMManager` for:
- Model lifecycle management
- Resource cleanup
- State persistence
- Memory optimization

## Example

```typescript
// Initialize model
const model = new MLXModel(modelPath, {
  contextSize: 2048,
  batchSize: 512,
  useGPU: true
});

// Register event handlers
model.onProgress.listen(event => {
  console.log('Generated:', event.partialText);
});

model.onStateChange.listen(event => {
  console.log('State:', event.state);
});

// Generate text
const result = await model.generate({
  input: 'Hello',
  maxTokens: 100,
  temperature: 0.7
});

console.log('Generated:', result.text);
```

## Memory Management

The model automatically handles:
- GPU memory allocation
- Cache management
- Resource cleanup
- Memory pressure events

## Error Handling

```typescript
try {
  await model.initialize();
} catch (error) {
  console.error('Initialization failed:', error);
}

try {
  const result = await model.generate(params);
} catch (error) {
  console.error('Generation failed:', error);
}
``` 