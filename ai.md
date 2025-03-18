# AI System Documentation

## Architecture Overview

The AI system consists of two primary components:

1. **LLMManager** - Responsible for:
   - Model file storage and handling
   - Metadata management
   - Model validation and importing
   - LLM identity creation and management

2. **AIAssistantModel** - Responsible for:
   - Using LLMs in conversation contexts
   - Managing AI topics and interactions
   - Controlling model usage in the system
   - Central control point for AI resources

## Model Types

The system supports two types of AI models:

1. **Local Models** - Models stored and run locally on the device:
   - Uses the llama.rn backend for inference
   - Requires model files (.gguf format) to be imported and stored locally
   - Naming format: `[model-name]@llama.local`

2. **Cloud Models** - Models accessed through provider APIs:
   - Currently supports Anthropic Claude models
   - Requires API key configuration in settings
   - Naming format: `[model-name]@[provider].local` (e.g., `claude-3-opus@anthropic.local`)

## Model Loading Process

The AI system requires a specific initialization sequence to properly load and enable models:

1. Model Storage
   - For local models: Model file is stored in `${STORAGE.PRIVATE}/models/`
   - For cloud models: Configuration is stored in settings
   - Metadata is stored using `storeVersionedObject`
   - Model identity is created using `LLMManager.setupLLMWithIdentity`

2. AI Topic Initialization
   - Must happen BEFORE enabling the provider
   - Creates necessary topic rooms and contacts
   - Called via `aiModel.initializeAITopics()`

3. Provider Configuration
   - For local models:
     ```typescript
     {
       modelPath: filename,
       modelName: metadata.name,
       architecture: metadata.architecture,
       threads: metadata.threads,
       batchSize: 512,
       temperature: 0.7
     }
     ```
   - For cloud models:
     ```typescript
     {
       endpoint: 'https://api.anthropic.com/v1/messages',
       apiKey: 'sk-ant-...',
       model: 'claude-3-opus',
       maxTokens: 2048,
       temperature: 0.7
     }
     ```

4. Provider Enablement
   - Only after topics initialized and config updated
   - Called via `aiModel.setProviderEnabled('local', true)` or `aiModel.setProviderEnabled('cloud', true)`

## Cloud Provider Setup

To use the Anthropic Claude API:

1. **API Key Configuration**
   - Obtain an API key from Anthropic
   - Configure in the app settings under "AI Provider Settings"
   - The API key must start with "sk-"

2. **Model Selection**
   - Choose from available Claude models:
     - claude-3-opus: Most capable model (up to 200K tokens context)
     - claude-3-sonnet: Balanced capability and speed
     - claude-3-haiku: Fastest model for quick responses

3. **Parameter Configuration**
   - `endpoint`: API endpoint URL (default: https://api.anthropic.com/v1/messages)
   - `maxTokens`: Maximum tokens to generate in responses (1-4096)
   - `temperature`: Response randomness (0.0-1.0)

4. **Implementation Details**
   - The `CloudProvider` class handles all API communication
   - Messages are sent using the Anthropic Messages API format
   - Default context size is set to 16K tokens
   - Responses are processed and streamed back to the conversation

## Identity Management

LLM identity management has been streamlined:

1. `LLMManager` provides the central method for identity creation:
   ```typescript
   // High-level method that handles all identity-related operations
   const updatedModel = await llmManager.setupLLMWithIdentity(modelConfig);
   ```

2. This creates or reuses identities for LLMs, ensuring:
   - Each model has a proper Person identity
   - The Person is added to contacts
   - A profile is created with appropriate descriptors
   - The model is updated with the personId
   - Required fields are present on the model

3. Email Naming Convention for AI Identities:
   The system now uses a standardized email format through the `generateAIEmail` helper:

   ```typescript
   /**
    * Generate a standardized email for an AI model
    * Follows the format:
    * - Local models: [slugified-model-name]@llama.local
    * - Cloud models: [model-name]@[provider].local (e.g., claude2@anthropic.local)
    */
   private generateAIEmail(model: LLM): string {
     // Slugify the model name (lowercase, spaces to hyphens, alphanumeric only)
     const slugifiedName = model.name
       .toLowerCase()
       .replace(/\s+/g, '-')
       .replace(/[^a-z0-9-]/g, '');
     
     // Determine domain based on model type
     if (model.modelType === 'cloud' && model.provider) {
       return `${slugifiedName}@${model.provider}.local`;
     }
     
     // Default to llama.local for local models
     return `${slugifiedName}@llama.local`;
   }
   ```
   
   Examples:
   - Local model: `mistral-7b-instruct-v0-2@llama.local`
   - Cloud model: `claude-3-opus@anthropic.local`

4. `AIAssistantModel` uses this service rather than duplicating functionality:
   ```typescript
   // AIAssistantModel now delegates identity creation to LLMManager
   async createAIContact(displayName, modelType, modelConfig) {
     const llmManager = await LLMManager.getInstance(...);
     const updatedModel = await llmManager.setupLLMWithIdentity(modelConfig);
     return ensureIdHash<Person>(updatedModel.personId);
   }
   ```

## Required Model Fields

When creating an LLM model object, ensure it includes ALL required fields:

```typescript
const modelObject: LLM = {
  $type$: 'LLM',
  name: 'Model Name',
  filename: 'filename.gguf',
  modelType: 'local',  // Use 'cloud' for Claude models
  provider: 'anthropic', // For cloud models
  deleted: false,
  // Required fields that must not be omitted
  active: false,              // Boolean indicating if model is active
  creator: '',                // String for creator info
  created: Date.now(),        // Timestamp for creation date
  modified: Date.now(),       // Timestamp for last modification
  // Other fields
  createdAt: new Date().toISOString(),
  lastUsed: new Date().toISOString(),
  usageCount: 0,
  // ... other fields
};
```

The system uses `LLMManager.createLLM()` to ensure all required fields are set correctly. Always use this method instead of creating objects directly to avoid missing required fields:

```typescript
const validModel = llmManager.createLLM({
  name: 'Model Name',
  filename: 'filename.gguf',
  modelType: 'local', // or 'cloud' for Claude
  provider: 'anthropic', // for cloud models
  // Only provide the fields you want to set - createLLM will handle the rest
});
```

Omitting any required field will result in errors like:
```
Error: M2O-PD1: Value for property "active" is missing but there is no "optional" flag
```

## Common Issues

1. "No model available" despite model being stored
   - Usually means the initialization sequence was incorrect
   - Topics must be initialized before enabling provider
   - Provider config must be updated before enabling

2. Model visible but not usable
   - Check if AI topics were properly initialized
   - Verify provider configuration has correct model path
   - Ensure provider was enabled after setup

3. Type errors in `createPerson` or `setupLLMWithIdentity`
   - The `leuteModel.createPerson()` function may not be available in all builds/environments
   - Always verify the function exists before calling it:
   ```typescript
   if (typeof this.leuteModel.createPerson === 'function') {
     const person = await this.leuteModel.createPerson();
     // ...
   } else {
     // Fall back to direct Person object creation
     const person = { 
       $type$: 'Person', 
       email: `${modelName}@llama.local` // Using the correct naming pattern
     };
     // ... store the person ...
   }
   ```

4. Cloud API authentication errors
   - Verify API key format (should start with "sk-")
   - Check network connectivity
   - Ensure endpoint URL is correct and accessible

5. Syntax errors in template strings
   - Always close template strings with backticks
   - Check for unterminated template literals in console logging
   ```typescript
   // WRONG:
   console.log(`Storing model: ${model.name}); // Missing closing backtick
   
   // CORRECT:
   console.log(`Storing model: ${model.name}`);
   ```

## Implementation Notes

The initialization sequence is critical. Always follow this order:

```typescript
// 1. Store model and metadata, including identity creation
const updatedModel = await llmManager.setupLLMWithIdentity(modelConfig);

// 2. Initialize AI topics
await aiModel.initializeAITopics();

// 3. Update provider configuration
// For local models:
await aiModel.updateProviderConfig('local', {
  settings: {
    modelPath: updatedModel.filename,
    modelName: updatedModel.name,
    architecture: updatedModel.architecture,
    // ... other settings
  }
});
// OR for cloud models:
await aiModel.updateProviderConfig('cloud', {
  settings: {
    endpoint: 'https://api.anthropic.com/v1/messages',
    apiKey: 'sk-ant-...',
    model: 'claude-3-opus',
    maxTokens: 2048,
    temperature: 0.7
  }
});

// 4. Enable the provider
await aiModel.setProviderEnabled('local', true); // or 'cloud' for cloud providers
```

Progress tracking during import:
- 0.1: Started copying
- 0.5: Model stored and identity created
- 0.7: Topics initialized
- 0.9: Config updated
- 1.0: Provider enabled

## Model Manager

The `LLMManager` handles:
- Model file storage
- Metadata management
- Model validation
- Import from files/URLs
- Identity creation and management

Key methods:
- `setupLLMWithIdentity`: Creates/updates LLM identity
- `importFromFile`/`importFromUrl`: Import models
- `createLLM`: Creates a properly formatted LLM object with all required fields
- `generateAIEmail`: Creates a standardized email for AI identity

Key events:
- `onModelImported`: Emitted when new model is imported
- `onModelsUpdated`: Emitted when models list changes

## Provider States

AI providers can be in these states:
1. No model available (initial state)
2. Model stored but not initialized
3. Model initialized but provider disabled
4. Model initialized and provider enabled (ready to use)

Always check provider state before operations and ensure proper initialization sequence is followed. 