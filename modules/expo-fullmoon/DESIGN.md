# ExpoFullmoon Design

## Architecture

### 1. Native Layer (MLX)
- `ExpoFullmoonModule.swift`: Native implementation using MLX for inference
- Handles model loading, text generation, and resource management
- Provides progress events and error handling
- Memory-efficient with proper cleanup

### 2. Module Interface
- `ExpoFullmoon.ts`: TypeScript interface to native module
- Type-safe API with proper error handling
- Event-based progress updates
- Configuration management

### 3. Provider Layer
- `FullmoonModel`: Manages MLX inference
  - Wraps ExpoFullmoon native module
  - Handles initialization and cleanup
  - Forwards progress events
  - Manages model state

- `AIModel`: Provider coordination
  - Manages multiple AI providers
  - Handles provider registration and selection
  - Coordinates initialization and cleanup
  - Routes generation requests

## Implementation Details

### 1. Model Configuration
```typescript
interface FullmoonConfig {
  modelPath: string;        // Path to model file
  nGpuLayers?: number;      // GPU acceleration
  threads?: number;         // CPU threads
  batchSize?: number;       // Processing batch size
}
```

### 2. Text Generation
```typescript
interface GenerateParams {
  input: string;           // Input text/prompt
  maxTokens?: number;      // Max tokens to generate
  temperature?: number;    // Sampling temperature
  topP?: number;          // Top-p sampling
  stopTokens?: string[];  // Stop sequences
  stream?: boolean;       // Stream tokens
}
```

### 3. Provider Interface
```typescript
interface AIProvider {
  name: string;
  capabilities: AICapability;
  initialize(): Promise<void>;
  generate(params: GenerateParams): Promise<GenerateResult>;
  cleanup(): Promise<void>;
}
```

### 4. Event System
- Progress updates during generation
- Provider availability changes
- Error propagation

## Error Handling

### 1. Native Errors
- Model loading failures
- Out of memory
- Invalid parameters
- Generation errors

### 2. Provider Errors
- Provider not found
- Provider not available
- Initialization failures
- Generation failures

## Performance

### 1. Memory Management
- Proper resource cleanup
- Cache management
- Memory pressure handling
- Background cleanup

### 2. Processing
- Configurable batch size
- Thread management
- GPU acceleration when available
- Progress monitoring

## Security

### 1. Processing
- Resource limits
- Input validation
- Error isolation
- State validation

## Testing

### 1. Unit Tests
- Native module tests
- Provider interface tests
- Error handling tests
- Event system tests

### 2. Integration Tests
- End-to-end flows
- Memory management
- Error recovery
- Performance monitoring

## Build Instructions

### Prerequisites
```bash
# Install MLX
brew install cmake mlx
```

### Build Module
```bash
# Build native module
cd modules/expo-fullmoon
npm run build
```

### Build & Run App
```bash
# From project root
npm install
cd ios && pod install && cd ..
npx expo run:ios
```

## Dependencies

### Required
- MLX for inference
- expo-modules-core
- React Native

### Optional
- Metal for GPU acceleration 