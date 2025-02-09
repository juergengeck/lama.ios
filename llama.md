# llama.rn Integration for lama.one

This document outlines the llama.rn integration strategy for lama.one. We use the llama.rn package which provides efficient local LLM inference through a React Native bridge.

⚠️ **IMPORTANT NOTES** ⚠️
- llama.rn is managed through npm/yarn
- Supports both iOS and Android
- Provides native optimizations for each platform
- Supports streaming inference
- Includes chat template support
- GPU acceleration via Metal on iOS (requires Apple7 GPU or newer)
- Currently only arm64-v8a/x86_64 on Android

## Package Structure

```
node_modules/llama.rn/
├── ios/                  # iOS native implementation
├── android/             # Android native implementation
├── lib/                 # TypeScript definitions and compiled code
│   ├── typescript/      # Type definitions
│   ├── commonjs/        # CommonJS build
│   └── module/          # ES modules build
├── src/                 # Source code
└── package.json         # Package metadata
```

## Key Design Points

1. **Clean Integration**
   - Managed through npm/yarn
   - Native code handled through auto-linking
   - Event-driven architecture with OEvent system

2. **Comprehensive API**
   - Full LLaMA model support
   - Streaming completion
   - Memory management
   - Progress tracking
   - State management
   - Chat template support
   - Tool calling support
   - Grammar-based sampling

3. **Configuration**
   ```typescript
   // Context parameters
   const config = {
     model: string;           // Path to model file
     contextSize: number;     // Context window size (default: 2048)
     batchSize: number;       // Batch size for inference (default: 512)
     threads: number;         // Number of threads (default: 4)
     use_mlock: boolean;      // Lock memory to prevent swapping
     n_gpu_layers: number;    // Number of layers to offload to GPU (iOS only)
   };
   ```

## Implementation

### 1. Model Interface (LamaOneModel.ts)
```typescript
class LamaOneModel {
    private modelPath: string;
    private state: ModelState;
    private initialized: boolean;
    private context: any;
    
    // Event emitters
    public readonly onProgress: OEvent<(event: GenerationProgressEvent) => void>;
    public readonly onStateChange: OEvent<(event: ModelStateEvent) => void>;
    public readonly onLoadProgress: OEvent<(event: { progress: number }) => void>;
    
    // Core functionality
    async initialize(): Promise<void>;
    async generate(params: GenerateParams): Promise<GenerateResult>;
    async cleanup(): Promise<void>;
    async getModelInfo(): Promise<ModelInfo>;
}
```

### 2. Type Definitions
```typescript
interface GenerateParams {
    prompt: string;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    stopTokens?: string[];
    // Chat support
    messages?: Array<{
        role: 'system' | 'user' | 'assistant';
        content: string;
    }>;
    // Tool calling support
    tools?: Array<{
        type: 'function';
        function: {
            name: string;
            description: string;
            parameters: object;
        };
    }>;
    tool_choice?: 'auto' | string;
}

interface GenerateResult {
    text: string;
    timeTaken: number;
    tool_calls?: Array<{
        id: string;
        type: 'function';
        function: {
            name: string;
            arguments: string;
        };
    }>;
}

interface ModelInfo {
    name?: string;
    path: string;
    size: number;
    backend: 'llama';
    device: string;
    capabilities: string[];
    memoryStats?: {
        memory: number;
        peakMemory: number;
        memoryLimit: number;
    };
}
```

## Best Practices

1. **Resource Management**
   - Always call cleanup() when done
   - Monitor memory usage with getModelInfo()
   - Handle initialization failures
   - Track model state changes
   - Consider using use_mlock to prevent swapping

2. **Streaming Support**
   - Use onProgress event for real-time updates
   - Handle state transitions properly
   - Implement proper error handling

3. **Error Handling**
   - Check file existence before loading
   - Handle initialization failures
   - Proper cleanup on errors
   - State management during errors

4. **Platform Specific**
   - iOS:
     - Enable Extended Virtual Addressing in iOS project
     - Metal support requires Apple7 GPU or newer
     - Not supported in iOS simulator
     - XCFramework Integration:
       ```ruby
       # Podfile configuration
       platform :ios, '16.0'
       
       # Static frameworks for everything except llama-rn
       use_frameworks! :linkage => :static
       
       target 'YourApp' do
         # Configure llama-rn pod
         pod 'llama-rn', 
           :path => '../node_modules/llama.rn',
           :modular_headers => true
           
         post_install do |installer|
           installer.pods_project.targets.each do |target|
             if target.name == 'llama-rn'
               target.build_configurations.each do |config|
                 # Ensure proper xcframework handling
                 config.build_settings['BUILD_LIBRARY_FOR_DISTRIBUTION'] = 'YES'
                 config.build_settings['ENABLE_BITCODE'] = 'NO'
               end
             end
           end
         end
       end
       ```
     - Important Build Settings:
       - BUILD_LIBRARY_FOR_DISTRIBUTION = YES (for proper module interface)
       - ENABLE_BITCODE = NO (not needed, can cause issues)
       - Uses modular headers for clean integration
     - XCFramework Structure:
       - ios-arm64 (device)
       - ios-arm64_x86_64-simulator
       - tvos-arm64
       - tvos-arm64_x86_64-simulator
   - Android:
     - Limited to arm64-v8a/x86_64 platforms
     - No GPU acceleration currently

## Debugging Tips

1. Check model loading:
```typescript
try {
    const model = new LamaOneModel(modelPath);
    model.onLoadProgress.add((event) => {
        console.log('Loading progress:', event.progress);
    });
    await model.initialize();
} catch (error) {
    console.error('Model loading failed:', error);
}
```

2. Monitor state and memory:
```typescript
model.onStateChange.add((event) => {
    console.log('Model state:', event.state);
    if (event.error) {
        console.error('Error:', event.error);
    }
});

const info = await model.getModelInfo();
console.log('Memory usage:', info.memoryStats);
```

This integration provides efficient local inference while maintaining a clean event-driven architecture. The implementation focuses on proper resource management and error handling while providing real-time feedback through events. 