# ExpoFullmoon

Local LLM inference for Expo using MLX.

## Features

- Fast local inference using MLX
- Token streaming support
- Metal acceleration on supported devices
- Memory-efficient state management
- Comprehensive error handling
- TypeScript support

## Installation

```bash
npx expo install expo-fullmoon
```

For bare React Native projects, also run:
```bash
npx pod-install
```

## Usage

### Basic Example

```typescript
import { ExpoFullmoon } from 'expo-fullmoon';

const fullmoon = new ExpoFullmoon();

// Initialize the model
await fullmoon.initialize({
  modelPath: 'path/to/model',
  nGpuLayers: 32,  // Use GPU acceleration
  threads: 4       // CPU threads for non-GPU operations
});

// Generate text
const result = await fullmoon.generate({
  input: 'Hello, how are you?',
  maxTokens: 128,
  temperature: 0.7
});

console.log(result.text);
```

### Streaming Generation

```typescript
const fullmoon = new ExpoFullmoon();

// Add progress listener
const subscription = fullmoon.addProgressListener((event) => {
  console.log('Token:', event.token);
  console.log('Speed:', event.speed, 'tokens/sec');
});

// Generate with streaming
const result = await fullmoon.generate({
  input: 'Tell me a story',
  stream: true
});

// Clean up
subscription.remove();
```

### State Management

```typescript
// Save model state
await fullmoon.saveState('path/to/state.json');

// Load model state
const success = await fullmoon.loadState('path/to/state.json');
```

### Memory Management

```typescript
// Purge model cache
fullmoon.purgeCache();

// Clean up resources
fullmoon.cleanup();
```

## API Reference

### Configuration

#### FullmoonConfig
- `modelPath: string` - Path to the model file
- `nGpuLayers?: number` - Number of layers to offload to GPU (0 for CPU-only)
- `threads?: number` - Number of CPU threads (default: 4)
- `batchSize?: number` - Processing batch size (default: 512)

#### GenerateParams
- `input: string` - Input text/prompt
- `maxTokens?: number` - Maximum tokens to generate (default: 128)
- `temperature?: number` - Sampling temperature (0.0-1.0, default: 0.8)
- `topP?: number` - Top-p sampling threshold (0.0-1.0, default: 0.95)
- `stopTokens?: string[]` - Strings that stop generation when encountered
- `stream?: boolean` - Enable token streaming (default: false)

### Methods

#### initialize(config: FullmoonConfig): Promise<void>
Initialize the model with the given configuration.

#### generate(params: GenerateParams): Promise<GenerateResult>
Generate text based on the input parameters.

#### tokenize(text: string): Promise<number[]>
Convert text into token IDs.

#### detokenize(tokens: number[]): Promise<string>
Convert token IDs back to text.

#### loadState(path: string): Promise<boolean>
Load model state from a file.

#### saveState(path: string): Promise<void>
Save model state to a file.

#### stopGeneration(): void
Stop ongoing text generation.

#### cleanup(): void
Clean up resources.

#### purgeCache(): void
Purge model cache to free memory.

#### checkMetalSupport(): Promise<boolean>
Check if Metal acceleration is supported.

#### addProgressListener(listener: (event: ProgressEvent) => void): Subscription
Add a listener for generation progress events.

### Error Handling

The module uses typed errors for better error handling:

```typescript
try {
  await fullmoon.initialize({ modelPath: 'invalid/path' });
} catch (error) {
  if (error instanceof FullmoonError) {
    switch (error.code) {
      case FullmoonErrorCode.MODEL_LOAD_FAILED:
        console.error('Model file not found or invalid');
        break;
      case FullmoonErrorCode.METAL_NOT_SUPPORTED:
        console.error('GPU acceleration not available');
        break;
      // ... handle other error codes
    }
  }
}
```

## Performance Tips

1. **GPU Acceleration**
   - Use `nGpuLayers` when Metal is supported
   - Check support with `checkMetalSupport()`

2. **Memory Management**
   - Call `purgeCache()` periodically for long-running sessions
   - Use `cleanup()` when done with the model

3. **Batch Processing**
   - Adjust `batchSize` based on available memory
   - Larger batches may improve performance but use more memory

4. **State Management**
   - Save/load state to resume sessions efficiently
   - Useful for maintaining context in chat applications

## Requirements

- iOS 15.1 or later
- Metal-capable device for GPU acceleration
- Sufficient memory for model loading

## License

MIT

# API documentation

- [Documentation for the main branch](https://github.com/expo/expo/blob/main/docs/pages/versions/unversioned/sdk/fullmoon.md)
- [Documentation for the latest stable release](https://docs.expo.dev/versions/latest/sdk/fullmoon/)

# Installation in managed Expo projects

For [managed](https://docs.expo.dev/archive/managed-vs-bare/) Expo projects, please follow the installation instructions in the [API documentation for the latest stable release](#api-documentation). If you follow the link and there is no documentation available then this library is not yet usable within managed projects &mdash; it is likely to be included in an upcoming Expo SDK release.

# Installation in bare React Native projects

For bare React Native projects, you must ensure that you have [installed and configured the `expo` package](https://docs.expo.dev/bare/installing-expo-modules/) before continuing.

### Add the package to your npm dependencies

```
npm install expo-fullmoon
```

### Configure for iOS

Run `npx pod-install` after installing the npm package.

# Contributing

Contributions are very welcome! Please refer to guidelines described in the [contributing guide]( https://github.com/expo/expo#contributing).
