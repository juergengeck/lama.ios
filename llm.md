# LLM Architecture

## Core Types

### ProviderConfig
Provider-specific configuration for accessing and running models:
```typescript
interface ProviderConfig {
    $type$: 'ProviderConfig';
    $version$: number;
    name: string;
    type: 'cloud' | 'anthropic' | 'huggingface' | 'local' | 'openai';
    enabled: boolean;
    lastUpdated: number;
    
    // Model settings
    modelName: string;
    temperature: number;
    maxTokens: number;
    
    // Provider access settings
    apiKey?: string;        // For OpenAI, Anthropic, HuggingFace, Cloud
    organization?: string;   // For OpenAI
    endpoint?: string;      // For HuggingFace, Cloud
    email?: string;         // For Anthropic
    
    // Local provider specific
    path?: string;
    backend?: 'llama' | 'mlx';
}
```

### LLM
Model metadata and runtime parameters:
```typescript
interface LLM {
    $type$: 'LLM';
    $version$: number;
    id: string;
    name: string;           // Used for ID calculation
    architecture: string;
    capabilities: string[];
    
    // Runtime settings
    temperature: number;
    maxTokens: number;
    parameters: number;
    contextLength: number;
    quantization?: string;
    
    // Metadata
    createdAt: string;
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    personId: SHA256IdHash<Person>;
    deleted: boolean;
}
```

## Design Principles

1. **Clear Separation of Concerns**
   - `ProviderConfig`: Handles provider access and configuration
   - `LLM`: Represents model metadata and runtime state
   - No mixing of provider settings with model definitions

2. **Simplified Structure**
   - No unnecessary nesting
   - Flat, easy to understand interfaces
   - Clear ownership of properties

3. **Runtime Settings**
   - Temperature and token limits part of LLM definition
   - Consistent across all providers
   - No provider-specific runtime parameters

4. **Provider Configuration**
   - All provider access settings in one place
   - Clear optional parameters for different provider types
   - Backend configuration for local models

## Implementation Plan

1. Update code to use correct interfaces:
   - Fix `LLMManager` to properly separate concerns
   - Update provider models to use `ProviderConfig`
   - Modify `AIAssistantModel` to work with clean interfaces

2. Remove redundant storage:
   - No duplicate storage of settings
   - Single source of truth for configurations
   - Clear update paths for settings

3. Clean up provider implementations:
   - Consistent initialization
   - Proper error handling
   - Clear state management

4. Update UI components:
   - Reflect new type structure
   - Proper settings management
   - Clear provider status display

## Benefits

- Cleaner architecture
- Easier to maintain
- Better type safety
- Clear data flow
- Simpler debugging
- Consistent behavior across providers 