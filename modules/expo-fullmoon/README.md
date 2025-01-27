# ExpoFullmoon

Local LLM inference for Expo using MLX, integrated with one.core's blob storage.

## Features

- Fast local inference using MLX
- Token streaming support
- Metal acceleration on supported devices
- Memory-efficient state management using one.core's blob storage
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
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { getInstanceDirectory } from '@refinio/one.core/lib/instance.js';

const fullmoon = new ExpoFullmoon();

// Store model file using one.core's blob storage
const modelBuffer = await fetch('path/to/model').then(r => r.arrayBuffer());
const modelResult = await storeArrayBufferAsBlob(modelBuffer);
const modelPath = `${getInstanceDirectory()}/blobs/${modelResult.hash}`;

// Initialize with the blob path
await fullmoon.initialize({
  modelPath,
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
- `modelPath: string` - Path to the model file in one.core's blob storage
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

## Storage Architecture

ExpoFullmoon integrates with one.core's blob storage system for efficient model management:

1. Models are stored as BLOBs using one.core's storage system
2. The native module directly accesses these files using the blob paths
3. No file duplication or copying is needed
4. Benefits from one.core's features:
   - SHA256 integrity checking
   - Deduplication
   - Efficient storage management

### Model Storage Flow

1. App Layer:
   ```typescript
   // Store model file
   const modelResult = await storeArrayBufferAsBlob(modelBuffer);
   const modelPath = `${getInstanceDirectory()}/blobs/${modelResult.hash}`;
   ```

2. Native Layer:
   ```typescript
   // Direct access to the model file
   await fullmoon.initialize({ modelPath });
   ```

## Error Handling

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

## Requirements

- iOS 15.1 or later
- Metal-capable device for GPU acceleration
- Sufficient memory for model loading
- one.core for blob storage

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
