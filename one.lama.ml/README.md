# lama.one.ml

Native ML inference for lama.one using Apple's MLX framework.

## Overview

This package provides high-performance native ML inference capabilities for lama.one using Apple's MLX framework. It's designed to run efficiently on Apple Silicon using Metal for GPU acceleration.

## Features

- High-performance ML inference using MLX
- Metal-accelerated computation on Apple Silicon
- Configurable model parameters
- Memory usage monitoring
- Automatic GPU/CPU device selection
- React Native bridge for seamless integration

## Installation

```bash
npm install lama.one.ml
```

### iOS Setup

The package uses MLX which requires iOS 15.1 or later and Apple Silicon devices.

Add the following to your Podfile:

```ruby
pod 'lama.one.ml', :path => '../node_modules/lama.one.ml'
```

Then run:

```bash
cd ios && pod install
```

## Usage

```typescript
import { LamaOneML } from 'lama.one.ml';

// Initialize
await LamaOneML.initialize();

// Load model
await LamaOneML.loadModel('path/to/model.mlx');

// Configure (optional)
await LamaOneML.setConfig({
  contextSize: 2048,
  batchSize: 512,
  useGPU: true,
  gpuCacheLimit: 512 * 1024 * 1024 // 512MB
});

// Generate text
const response = await LamaOneML.generate({
  prompt: "Hello, how are you?",
  maxTokens: 100,
  temperature: 0.7,
  topP: 0.9
});

// Get memory statistics
const stats = await LamaOneML.getMemoryStats();
console.log('GPU Memory Usage:', stats.gpuMemory);
console.log('Device:', stats.deviceName);

// Cleanup when done
LamaOneML.cleanup();
```

## API Reference

### Methods

#### `initialize()`
Initializes the ML environment and checks device availability.

#### `loadModel(path: string)`
Loads a model from the specified path. The model should be in MLX format with a corresponding tokenizer file.

#### `generate(options: GenerateOptions)`
Generates text based on the input prompt.

```typescript
interface GenerateOptions {
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
}
```

#### `setConfig(config: ModelConfig)`
Configures model parameters.

```typescript
interface ModelConfig {
  contextSize?: number;
  batchSize?: number;
  useGPU?: boolean;
  gpuCacheLimit?: number;
}
```

#### `getMemoryStats()`
Returns current memory usage statistics.

```typescript
interface MemoryStats {
  gpuMemory: number;
  gpuCacheLimit: number;
  deviceName: string;
}
```

#### `cleanup()`
Releases model resources and clears GPU cache.

## Requirements

- iOS 15.1+
- Apple Silicon Mac for development
- React Native 0.71.0+

## Performance Considerations

- The package automatically selects the best available device (GPU/CPU)
- GPU memory usage is monitored and can be configured
- Batch size and context size can be tuned for optimal performance
- Memory is automatically managed, but manual cleanup is recommended when the model is no longer needed

## License

MIT

## Acknowledgments

- Apple for MLX, CoreML and Metal frameworks
- The llama.cpp team for GGUF format
- The React Native community

## Related Projects

- [MLX](https://github.com/ml-explore/mlx) - Apple's ML framework
- [llama.cpp](https://github.com/ggerganov/llama.cpp) - GGUF reference implementation
- [one.leute](https://github.com/yourusername/one.leute) - Web UI reference implementation 