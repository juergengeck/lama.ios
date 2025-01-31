# AI System Documentation

## Model Loading Process

The AI system requires a specific initialization sequence to properly load and enable models:

1. Model Storage
   - Model file is stored in `${STORAGE.PRIVATE}/AIModels/`
   - Metadata is stored using `storeVersionedObject`
   - Model filename is used as reference

2. AI Topic Initialization
   - Must happen BEFORE enabling the provider
   - Creates necessary topic rooms and contacts
   - Called via `aiModel.initializeAITopics()`

3. Provider Configuration
   - Updates local provider settings with model info:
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

4. Provider Enablement
   - Only after topics initialized and config updated
   - Called via `aiModel.setProviderEnabled('local', true)`

## Common Issues

1. "No model available" despite model being stored
   - Usually means the initialization sequence was incorrect
   - Topics must be initialized before enabling provider
   - Provider config must be updated before enabling

2. Model visible but not usable
   - Check if AI topics were properly initialized
   - Verify provider configuration has correct model path
   - Ensure provider was enabled after setup

## Implementation Notes

The initialization sequence is critical. Always follow this order:

```typescript
// 1. Store model and metadata
const filename = await modelManager.importFromFile(fileUri, metadata);

// 2. Initialize AI topics
await aiModel.initializeAITopics();

// 3. Update provider configuration
await aiModel.updateProviderConfig('local', {
  settings: {
    modelPath: filename,
    modelName: metadata.name,
    architecture: metadata.architecture,
    // ... other settings
  }
});

// 4. Enable the provider
await aiModel.setProviderEnabled('local', true);
```

Progress tracking during import:
- 0.1: Started copying
- 0.5: Model stored
- 0.7: Topics initialized
- 0.9: Config updated
- 1.0: Provider enabled

## Model Manager

The `AIModelManager` handles:
- Model file storage
- Metadata management
- Model validation
- Import from files/URLs

Key events:
- `onModelImported`: Emitted when new model is imported
- Model state changes during initialization

## Provider States

Local AI provider can be in these states:
1. No model available (initial state)
2. Model stored but not initialized
3. Model initialized but provider disabled
4. Model initialized and provider enabled (ready to use)

Always check provider state before operations and ensure proper initialization sequence is followed. 