# Integration Guide

Complete guide for integrating `@lama/mlx` into your React Native app.

## Step 1: Install Package

Add to your `package.json`:

```json
{
  "dependencies": {
    "@lama/mlx": "file:./packages/lama.mlx",
    "@lama/core": "file:./packages/lama.core"
  }
}
```

Then install:

```bash
npm install
```

## Step 2: iOS Native Setup

### Add MLX to Podfile

Edit `ios/Podfile` and add:

```ruby
target 'YourApp' do
  # ... existing pods ...

  # MLX Framework for on-device AI
  pod 'MLX', :git => 'https://github.com/ml-explore/mlx-swift', :branch => 'main'
end
```

### Install Pods

```bash
cd ios
pod install
cd ..
```

### Add Swift Files to Xcode

1. Open your project in Xcode: `open ios/YourApp.xcworkspace`
2. Right-click on your project in the navigator
3. Select "Add Files to YourApp"
4. Navigate to `packages/lama.mlx/ios/`
5. Select all `.swift` and `.m` files
6. Ensure "Copy items if needed" is **unchecked** (use references)
7. Click "Add"

### Configure Swift Bridge Header

If you don't have a bridging header yet:

1. In Xcode, go to Build Settings
2. Search for "Swift Objective-C Bridging Header"
3. Set value to: `YourApp/YourApp-Bridging-Header.h`

## Step 3: React Native Integration

### Initialize in AppModel

```typescript
// src/models/AppModel.ts
import { MLXLLMManager } from '@lama/mlx';
import { AIHandler } from '@lama/core/handlers/AIHandler';
import { TopicAnalysisHandler } from '@lama/core/handlers/TopicAnalysisHandler';

export class AppModel extends StateMachine<...> {
  private mlxLLMManager?: MLXLLMManager;
  private aiHandler?: AIHandler;
  private topicAnalysisHandler?: TopicAnalysisHandler;

  async init(): Promise<void> {
    // ... existing initialization ...

    // Initialize MLX LLM Manager
    console.log('[AppModel] Initializing MLX LLM Manager');
    this.mlxLLMManager = new MLXLLMManager();
    await this.mlxLLMManager.init();

    // Initialize handlers with MLX backend
    this.aiHandler = new AIHandler(
      this.mlxLLMManager,
      this.aiAssistantModel,
      this.topicModel,
      this, // nodeOneCore
      null  // stateManager (optional)
    );

    this.topicAnalysisHandler = new TopicAnalysisHandler(
      this.topicAnalysisModel,
      this.topicModel,
      this.mlxLLMManager,
      this
    );

    console.log('[AppModel] MLX integration complete');
  }

  // Expose handlers
  getAIHandler(): AIHandler {
    if (!this.aiHandler) {
      throw new Error('AIHandler not initialized');
    }
    return this.aiHandler;
  }

  getTopicAnalysisHandler(): TopicAnalysisHandler {
    if (!this.topicAnalysisHandler) {
      throw new Error('TopicAnalysisHandler not initialized');
    }
    return this.topicAnalysisHandler;
  }

  getMLXManager(): MLXLLMManager {
    if (!this.mlxLLMManager) {
      throw new Error('MLXLLMManager not initialized');
    }
    return this.mlxLLMManager;
  }
}
```

## Step 4: Usage Examples

### Basic Chat Component

```typescript
// src/components/AIChat.tsx
import React, { useState } from 'react';
import { View, TextInput, Button, Text, ScrollView } from 'react-native';
import { useAppModel } from '@src/hooks/useAppModel';

export function AIChat() {
  const appModel = useAppModel();
  const [input, setInput] = useState('');
  const [response, setResponse] = useState('');
  const [streaming, setStreaming] = useState(false);

  const handleSend = async () => {
    if (!input.trim()) return;

    setStreaming(true);
    setResponse('');

    const aiHandler = appModel.getAIHandler();

    await aiHandler.chat({
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: input }
      ],
      stream: true
    }, {
      send: (channel: string, data: any) => {
        if (channel === 'ai:stream-chunk') {
          setResponse(data.partial);
        } else if (channel === 'ai:stream-complete') {
          setStreaming(false);
        }
      }
    });
  };

  return (
    <View style={{ padding: 20 }}>
      <TextInput
        value={input}
        onChangeText={setInput}
        placeholder="Ask something..."
        style={{ borderWidth: 1, padding: 10, marginBottom: 10 }}
      />
      <Button title="Send" onPress={handleSend} disabled={streaming} />

      <ScrollView style={{ marginTop: 20, maxHeight: 400 }}>
        <Text>{response}</Text>
      </ScrollView>
    </View>
  );
}
```

### Model Selection

```typescript
// src/components/ModelSelector.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, Button, ActivityIndicator } from 'react-native';
import { useAppModel } from '@src/hooks/useAppModel';

export function ModelSelector() {
  const appModel = useAppModel();
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentModel, setCurrentModel] = useState<string | null>(null);

  useEffect(() => {
    loadModels();
  }, []);

  const loadModels = async () => {
    const mlxManager = appModel.getMLXManager();
    const availableModels = mlxManager.getAvailableModels();
    setModels(availableModels);
    setCurrentModel(mlxManager.defaultModelId);
  };

  const handleSelectModel = async (modelId: string) => {
    setLoading(true);
    try {
      const mlxManager = appModel.getMLXManager();
      await mlxManager.setDefaultModel(modelId);
      setCurrentModel(modelId);
    } catch (error) {
      console.error('Failed to load model:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ padding: 20 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>
        Select AI Model
      </Text>

      {loading && <ActivityIndicator size="large" />}

      {models.map(model => (
        <View key={model.id} style={{ marginBottom: 10 }}>
          <Button
            title={`${model.name} ${model.id === currentModel ? '✓' : ''}`}
            onPress={() => handleSelectModel(model.id)}
            disabled={loading}
          />
          <Text style={{ fontSize: 12, color: '#666', marginTop: 5 }}>
            {model.description || model.id}
          </Text>
        </View>
      ))}
    </View>
  );
}
```

### Direct MLX Usage (Low-Level)

```typescript
// Direct access to MLX without handlers
import { MLXModule } from '@lama/mlx';

// Load model
await MLXModule.loadModel('llama-3.2-3b', (progress) => {
  console.log(`Loading: ${(progress.progress * 100).toFixed(0)}%`);
});

// Chat with streaming
await MLXModule.chat({
  messages: [
    { role: 'system', content: 'You are a helpful assistant.' },
    { role: 'user', content: 'What is TypeScript?' }
  ],
  stream: true,
  onChunk: (chunk) => {
    console.log('Chunk:', chunk);
  },
  onComplete: (response) => {
    console.log('Complete:', response);
  },
  onError: (error) => {
    console.error('Error:', error);
  }
});
```

## Step 5: Testing

### Test Model Loading

```typescript
import { MLXModule } from '@lama/mlx';

// Check if available
if (MLXModule.isAvailable()) {
  console.log('MLX is available on this device');

  // List models
  const models = MLXModule.getAvailableModels();
  console.log('Available models:', models);

  // Load and test
  await MLXModule.loadModel('llama-3.2-3b');

  const response = await MLXModule.chat({
    messages: [{ role: 'user', content: 'Hello!' }]
  });

  console.log('Response:', response);
} else {
  console.log('MLX not available (iOS only)');
}
```

## Troubleshooting

### Build Errors

**Error: "Module 'MLX' not found"**

- Run `cd ios && pod install`
- Clean build folder in Xcode: Product → Clean Build Folder
- Restart Metro bundler

**Error: "Swift bridge not configured"**

- Ensure bridging header is set in Build Settings
- Add `#import <React/RCTBridgeModule.h>` to bridging header

### Runtime Errors

**Error: "Model not loaded"**

- Call `loadModel()` before using `chat()`
- Models download ~2GB on first use
- Check internet connection for first download

**Error: "Out of memory"**

- Device needs 6GB+ RAM for larger models
- Try smaller model (phi-2 instead of llama-3.2-3b)
- Close other apps to free memory

### Performance Issues

**Slow generation speed**

- Older devices (iPhone 11 and below) are slower
- Reduce `maxTokens` parameter
- Use phi-2 model for faster inference

**High battery usage**

- This is expected for on-device AI
- Metal framework is already optimized
- Limit continuous generation sessions

## Next Steps

- Integrate with chat UI components
- Add topic analysis features
- Implement conversation context
- Create custom prompts and personas
- Add model management UI

See [README.md](./README.md) for API documentation.
