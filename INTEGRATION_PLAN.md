# lama.mlx + lama.core Integration Plan

## Objective

Integrate **@lama/mlx** (Apple MLX Framework) and **@lama/core** (business logic handlers) into the lama React Native app to enable:

1. **On-device LLM inference** using Apple's MLX Framework (iOS)
2. **Transport-agnostic business logic** via lama.core handlers
3. **Unified LLM interface** supporting multiple backends (MLX, llama.rn, external APIs)

## Current State Analysis

### Existing Architecture

```
AppModel
├── LLMManager (manages llama.rn models from filesystem)
├── AIAssistantModel (coordinates AI functionality)
│   ├── AITopicManager
│   ├── AIMessageProcessor
│   ├── AIPromptBuilder
│   ├── AITaskManager
│   └── AIContactManager
├── TopicModel (chat/messaging)
├── LeuteModel (contacts)
└── TransportManager (networking)
```

### Key Findings

1. ✅ **LLMManager exists** - Manages llama.rn models, handles file operations
2. ✅ **AIAssistantModel exists** - Coordinates AI features, manages topics and messages
3. ❌ **lama.core NOT used** - No imports of @lama/core handlers anywhere
4. ❌ **MLX NOT integrated** - No Apple MLX support
5. ✅ **Clean architecture** - Good separation of concerns, easy to extend

## Integration Strategy

### Phase 1: Foundation (Core Infrastructure)

**Goal**: Add lama.core handlers and MLX as alternate LLM backend

#### 1.1 Create Unified LLM Backend Interface

Create an abstraction layer that can use different backends:

**File**: `src/models/ai/LLMBackend.ts`

```typescript
/**
 * LLMBackend - Unified interface for different LLM backends
 * Supports: llama.rn, MLX, external APIs (Claude, OpenAI)
 */

export interface LLMBackendConfig {
  type: 'llamarn' | 'mlx' | 'claude' | 'openai';
  modelId?: string;
  apiKey?: string;
}

export interface LLMBackend {
  // Initialization
  init(): Promise<void>;
  isInitialized: boolean;

  // Model management
  getAvailableModels(): LLMModel[];
  loadModel(modelId: string): Promise<void>;
  setDefaultModel(modelId: string): Promise<void>;

  // Generation
  chat(messages: ChatMessage[], modelId?: string): Promise<string>;
  chatWithAnalysis(
    messages: ChatMessage[],
    modelId?: string,
    options?: { onStream?: (chunk: string) => void }
  ): Promise<{ response: string; analysis?: any }>;

  // Cleanup
  cleanup(): Promise<void>;
}

export interface LLMModel {
  id: string;
  name: string;
  provider: string;
  isLoaded?: boolean;
  isDefault?: boolean;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
```

#### 1.2 Create Backend Implementations

**File**: `src/models/ai/backends/LlamaRNBackend.ts`

```typescript
import { LLMBackend } from '../LLMBackend';
import { LLMManager as ExistingLLMManager } from '../LLMManager';

/**
 * Adapter for existing llama.rn LLMManager
 */
export class LlamaRNBackend implements LLMBackend {
  private llmManager: ExistingLLMManager;
  public isInitialized = false;

  constructor(llmManager: ExistingLLMManager) {
    this.llmManager = llmManager;
  }

  async init() {
    await this.llmManager.init();
    this.isInitialized = true;
  }

  // Implement rest of LLMBackend interface by delegating to existing LLMManager
  // ...
}
```

**File**: `src/models/ai/backends/MLXBackend.ts`

```typescript
import { LLMBackend } from '../LLMBackend';
import { MLXLLMManager } from '@lama/mlx';

/**
 * MLX backend using Apple's MLX Framework
 */
export class MLXBackend implements LLMBackend {
  private mlxManager: MLXLLMManager;
  public isInitialized = false;

  constructor() {
    this.mlxManager = new MLXLLMManager();
  }

  async init() {
    await this.mlxManager.init();
    this.isInitialized = true;
  }

  // Implement rest by delegating to MLXLLMManager
  // ...
}
```

#### 1.3 Create Backend Registry

**File**: `src/models/ai/LLMBackendRegistry.ts`

```typescript
/**
 * Registry for managing multiple LLM backends
 * Allows switching between llama.rn, MLX, and external APIs
 */

export class LLMBackendRegistry {
  private backends = new Map<string, LLMBackend>();
  private activeBackendId: string = 'llamarn'; // Default

  registerBackend(id: string, backend: LLMBackend) {
    this.backends.set(id, backend);
  }

  async setActiveBackend(id: string) {
    const backend = this.backends.get(id);
    if (!backend) throw new Error(`Backend not found: ${id}`);

    if (!backend.isInitialized) {
      await backend.init();
    }

    this.activeBackendId = id;
  }

  getActiveBackend(): LLMBackend {
    return this.backends.get(this.activeBackendId)!;
  }
}
```

#### 1.4 Integrate lama.core Handlers

**File**: `src/models/ai/handlers/index.ts`

```typescript
/**
 * lama.core handler integration
 * Provides transport-agnostic business logic
 */

import { AIHandler } from '@lama/core/handlers/AIHandler';
import { TopicAnalysisHandler } from '@lama/core/handlers/TopicAnalysisHandler';
import type { LLMBackend } from '../LLMBackend';

export class LamaCoreHandlers {
  public aiHandler: AIHandler;
  public topicAnalysisHandler: TopicAnalysisHandler;

  constructor(
    llmBackend: LLMBackend,
    appModel: any // AppModel reference
  ) {
    // Initialize AIHandler with current backend
    this.aiHandler = new AIHandler(
      llmBackend as any, // MLXLLMManager or adapter
      appModel.aiAssistantModel,
      appModel.topicModel,
      appModel, // nodeOneCore
      null      // stateManager (optional)
    );

    // Initialize TopicAnalysisHandler
    this.topicAnalysisHandler = new TopicAnalysisHandler(
      appModel.topicAnalysisModel, // Need to create this
      appModel.topicModel,
      llmBackend as any,
      appModel
    );
  }

  // Update handlers when backend changes
  updateBackend(newBackend: LLMBackend, appModel: any) {
    this.aiHandler.setModels(
      newBackend as any,
      appModel.aiAssistantModel,
      appModel.topicModel,
      appModel
    );

    this.topicAnalysisHandler.setModels(
      appModel.topicAnalysisModel,
      appModel.topicModel,
      newBackend as any,
      appModel
    );
  }
}
```

#### 1.5 Update AppModel

**File**: `src/models/AppModel.ts` (modifications)

```typescript
import { LLMBackendRegistry } from './ai/LLMBackendRegistry';
import { LlamaRNBackend } from './ai/backends/LlamaRNBackend';
import { MLXBackend } from './ai/backends/MLXBackend';
import { LamaCoreHandlers } from './ai/handlers';
import { Platform } from 'react-native';

export class AppModel extends StateMachine<...> {
  // ... existing properties ...

  // New: Backend management
  private llmBackendRegistry!: LLMBackendRegistry;
  private lamaCoreHandlers?: LamaCoreHandlers;

  // New: Topic analysis (required by lama.core)
  public topicAnalysisModel?: any; // TODO: Import from @lama/core

  async init(): Promise<void> {
    // ... existing init code ...

    // Initialize LLM Backend Registry
    console.log('[AppModel] Initializing LLM backends...');
    this.llmBackendRegistry = new LLMBackendRegistry();

    // Register llama.rn backend (existing)
    const llamarnBackend = new LlamaRNBackend(this._llmManager!);
    this.llmBackendRegistry.registerBackend('llamarn', llamarnBackend);
    await this.llmBackendRegistry.setActiveBackend('llamarn');

    // Register MLX backend (iOS only)
    if (Platform.OS === 'ios') {
      console.log('[AppModel] Registering MLX backend for iOS');
      const mlxBackend = new MLXBackend();
      this.llmBackendRegistry.registerBackend('mlx', mlxBackend);

      // Optionally set MLX as default on iOS
      // await this.llmBackendRegistry.setActiveBackend('mlx');
    }

    // Initialize lama.core handlers
    console.log('[AppModel] Initializing lama.core handlers...');
    const activeBackend = this.llmBackendRegistry.getActiveBackend();
    this.lamaCoreHandlers = new LamaCoreHandlers(activeBackend, this);

    // ... rest of init ...
  }

  // Public getters for handlers
  getAIHandler() {
    return this.lamaCoreHandlers?.aiHandler;
  }

  getTopicAnalysisHandler() {
    return this.lamaCoreHandlers?.topicAnalysisHandler;
  }

  // Backend switching
  async switchLLMBackend(backendId: 'llamarn' | 'mlx') {
    console.log(`[AppModel] Switching to ${backendId} backend`);
    await this.llmBackendRegistry.setActiveBackend(backendId);

    const newBackend = this.llmBackendRegistry.getActiveBackend();
    this.lamaCoreHandlers?.updateBackend(newBackend, this);
  }
}
```

---

### Phase 2: iOS Native Setup

#### 2.1 Add Package Dependency

**File**: `package.json` (modification)

```json
{
  "dependencies": {
    "@lama/mlx": "file:./packages/lama.mlx",
    "@lama/core": "file:../lama.core"
  }
}
```

#### 2.2 iOS Podfile Update

**File**: `ios/Podfile` (modification)

```ruby
target 'lama' do
  # ... existing pods ...

  # MLX Framework for on-device AI (iOS only)
  pod 'MLX', :git => 'https://github.com/ml-explore/mlx-swift', :branch => 'main'
end
```

**Commands**:
```bash
npm install
cd ios && pod install && cd ..
```

#### 2.3 Add Swift Files to Xcode

**Manual Steps**:
1. Open `ios/lama.xcworkspace` in Xcode
2. Right-click project → "Add Files to lama"
3. Navigate to `packages/lama.mlx/ios/`
4. Select:
   - `MLXBridgeModule.swift`
   - `MLXBridgeModule.m`
   - `LLMEvaluator.swift`
5. **Uncheck** "Copy items if needed" (use references)
6. Click "Add"

#### 2.4 Configure Bridging Header

**File**: `ios/lama-Bridging-Header.h` (create or modify)

```objc
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
```

**Xcode Build Settings**:
- Search for "Bridging Header"
- Set to: `lama/lama-Bridging-Header.h`

---

### Phase 3: UI Integration

#### 3.1 Backend Selection Component

**File**: `app/(screens)/settings/ai-backend-settings.tsx`

```typescript
import { useState, useEffect } from 'react';
import { View, Text, Button } from 'react-native';
import { useAppModel } from '@src/hooks/useAppModel';
import { Platform } from 'react-native';

export default function AIBackendSettings() {
  const appModel = useAppModel();
  const [currentBackend, setCurrentBackend] = useState('llamarn');
  const [switching, setSwitching] = useState(false);

  const handleSwitch = async (backend: 'llamarn' | 'mlx') => {
    setSwitching(true);
    try {
      await appModel.switchLLMBackend(backend);
      setCurrentBackend(backend);
    } catch (error) {
      console.error('Failed to switch backend:', error);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <View style={{ padding: 20 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>
        AI Backend
      </Text>

      <Button
        title={`llama.rn ${currentBackend === 'llamarn' ? '✓' : ''}`}
        onPress={() => handleSwitch('llamarn')}
        disabled={switching}
      />

      {Platform.OS === 'ios' && (
        <Button
          title={`Apple MLX (On-Device) ${currentBackend === 'mlx' ? '✓' : ''}`}
          onPress={() => handleSwitch('mlx')}
          disabled={switching}
        />
      )}

      <Text style={{ marginTop: 20, fontSize: 12, color: '#666' }}>
        {currentBackend === 'mlx'
          ? 'Using on-device AI with Apple MLX (privacy-first, offline)'
          : 'Using llama.rn (cross-platform)'}
      </Text>
    </View>
  );
}
```

#### 3.2 MLX Model Selection

**File**: `app/(screens)/settings/mlx-models.tsx`

```typescript
import { useState, useEffect } from 'react';
import { View, Text, Button, ActivityIndicator } from 'react-native';
import { MLXModule } from '@lama/mlx';

export default function MLXModelSelection() {
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);

  useEffect(() => {
    loadModels();
  }, []);

  const loadModels = async () => {
    const available = MLXModule.getAvailableModels();
    setModels(available);

    const current = await MLXModule.getCurrentModel();
    setSelectedModel(current);
  };

  const handleSelectModel = async (modelId: string) => {
    setLoading(true);
    try {
      await MLXModule.loadModel(modelId, (progress) => {
        console.log(`Loading: ${(progress.progress * 100).toFixed(0)}%`);
      });
      setSelectedModel(modelId);
    } catch (error) {
      console.error('Failed to load model:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ padding: 20 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>
        MLX Models
      </Text>

      {loading && (
        <ActivityIndicator size="large" style={{ marginVertical: 20 }} />
      )}

      {models.map(model => (
        <View key={model.id} style={{ marginBottom: 15 }}>
          <Button
            title={`${model.name} ${model.id === selectedModel ? '✓' : ''}`}
            onPress={() => handleSelectModel(model.id)}
            disabled={loading}
          />
          <Text style={{ fontSize: 12, color: '#666', marginTop: 5 }}>
            {model.description}
          </Text>
          <Text style={{ fontSize: 11, color: '#999' }}>
            Size: {(model.size / 1e9).toFixed(1)} GB
          </Text>
        </View>
      ))}
    </View>
  );
}
```

#### 3.3 Chat with Handler Integration

**File**: `app/(screens)/chat/[topicId].tsx` (modifications)

```typescript
import { useAppModel } from '@src/hooks/useAppModel';

export default function ChatScreen({ route }: any) {
  const appModel = useAppModel();
  const { topicId } = route.params;
  const [response, setResponse] = useState('');
  const [streaming, setStreaming] = useState(false);

  const handleSendMessage = async (text: string) => {
    setStreaming(true);
    setResponse('');

    // Use lama.core AIHandler
    const aiHandler = appModel.getAIHandler();

    if (!aiHandler) {
      console.error('AIHandler not available');
      return;
    }

    try {
      await aiHandler.chat({
        messages: [
          { role: 'system', content: 'You are a helpful assistant.' },
          { role: 'user', content: text }
        ],
        stream: true,
        topicId
      }, {
        // Event sender for streaming
        send: (channel: string, data: any) => {
          if (channel === 'ai:stream-chunk') {
            setResponse(data.partial);
          } else if (channel === 'ai:stream-complete') {
            setStreaming(false);
          }
        }
      });
    } catch (error) {
      console.error('Chat error:', error);
      setStreaming(false);
    }
  };

  return (
    <View>
      {/* Chat UI */}
      <Text>{response}</Text>
      {streaming && <ActivityIndicator />}
    </View>
  );
}
```

---

### Phase 4: Testing & Validation

#### 4.1 Unit Tests

**File**: `src/models/ai/__tests__/LLMBackendRegistry.test.ts`

```typescript
import { LLMBackendRegistry } from '../LLMBackendRegistry';
import { MLXBackend } from '../backends/MLXBackend';

describe('LLMBackendRegistry', () => {
  it('should register and switch backends', async () => {
    const registry = new LLMBackendRegistry();
    const mlxBackend = new MLXBackend();

    registry.registerBackend('mlx', mlxBackend);
    await registry.setActiveBackend('mlx');

    const active = registry.getActiveBackend();
    expect(active).toBe(mlxBackend);
  });
});
```

#### 4.2 Integration Tests

**File**: `src/models/ai/__tests__/lama-core-integration.test.ts`

```typescript
describe('lama.core Integration', () => {
  it('should work with MLXBackend', async () => {
    const mlxBackend = new MLXBackend();
    await mlxBackend.init();

    const aiHandler = new AIHandler(mlxBackend as any, ...);

    const result = await aiHandler.chat({
      messages: [{ role: 'user', content: 'Hello' }]
    });

    expect(result.success).toBe(true);
  });
});
```

#### 4.3 Device Testing Checklist

- [ ] Build succeeds on iOS
- [ ] MLX module loads correctly
- [ ] Can switch between backends
- [ ] llama.rn backend still works
- [ ] MLX backend initializes
- [ ] Model download works
- [ ] Streaming chat works
- [ ] Non-streaming chat works
- [ ] Topic analysis works
- [ ] Memory usage acceptable
- [ ] Battery usage acceptable

---

## Implementation Timeline

### Week 1: Foundation
- [ ] Day 1-2: Create LLMBackend interface and backends
- [ ] Day 3-4: Create LLMBackendRegistry
- [ ] Day 5: Integrate lama.core handlers

### Week 2: iOS Native
- [ ] Day 1: Add package dependencies
- [ ] Day 2: Update Podfile and install
- [ ] Day 3: Add Swift files to Xcode
- [ ] Day 4-5: Fix any build issues

### Week 3: UI Integration
- [ ] Day 1-2: Backend selection UI
- [ ] Day 3-4: MLX model selection UI
- [ ] Day 5: Update chat screens

### Week 4: Testing
- [ ] Day 1-2: Unit tests
- [ ] Day 3-4: Integration tests
- [ ] Day 5: Device testing

---

## Migration Strategy

### Backward Compatibility

1. **Default to llama.rn**: Existing users continue with llama.rn
2. **Opt-in MLX**: Users manually enable MLX in settings
3. **No Breaking Changes**: All existing AI features continue to work
4. **Graceful Degradation**: If MLX fails, fall back to llama.rn

### User Communication

**Settings Screen Message**:
```
🎉 New: On-Device AI with Apple MLX

Privacy-first AI that runs entirely on your device:
• No data sent to servers
• Works offline
• Zero API costs
• Optimized for Apple Silicon

Available on: iOS 15+
Recommended: iPhone 12 or newer

[Try MLX] [Learn More]
```

---

## Success Metrics

### Technical
- ✅ Build succeeds with no errors
- ✅ Both backends work independently
- ✅ Switching between backends is seamless
- ✅ lama.core handlers integrated
- ✅ Memory usage < 3GB
- ✅ Battery drain < 2% per hour

### User Experience
- ✅ Chat response time < 500ms (first token)
- ✅ Streaming feels instant
- ✅ UI doesn't freeze during generation
- ✅ Model download progress visible
- ✅ Clear error messages

### Privacy
- ✅ No network calls during MLX inference
- ✅ All data stays on-device
- ✅ No telemetry without consent

---

## Risks & Mitigation

### Risk 1: MLX Framework Compatibility
**Impact**: High
**Mitigation**: Test on multiple iOS versions (15, 16, 17)

### Risk 2: Memory Issues
**Impact**: High
**Mitigation**: Implement aggressive model unloading, memory warnings

### Risk 3: Build Complexity
**Impact**: Medium
**Mitigation**: Clear documentation, automated scripts

### Risk 4: User Confusion
**Impact**: Low
**Mitigation**: Clear UI, defaults to llama.rn

---

## Documentation Updates

### Files to Update
- [ ] `README.md` - Add MLX section
- [ ] `CLAUDE.md` - Update architecture
- [ ] `docs/AI.md` - Document backends
- [ ] `docs/MLX.md` - MLX-specific guide

---

## Future Enhancements

### Phase 5: Advanced Features
- [ ] Multi-model support (load multiple models)
- [ ] Model quantization options
- [ ] Custom model loading
- [ ] Prompt caching
- [ ] Fine-tuning support

### Phase 6: Cross-Platform
- [ ] Android alternative (llama.cpp)
- [ ] Web worker support (WASM)
- [ ] Desktop (Electron with MLX)

---

## Appendix: File Structure

```
src/models/ai/
├── LLMBackend.ts              # Interface definition
├── LLMBackendRegistry.ts      # Backend registry
├── backends/
│   ├── LlamaRNBackend.ts     # llama.rn adapter
│   ├── MLXBackend.ts         # MLX adapter
│   └── ExternalAPIBackend.ts # Future: Claude/OpenAI
├── handlers/
│   └── index.ts              # lama.core integration
└── __tests__/
    ├── LLMBackendRegistry.test.ts
    └── lama-core-integration.test.ts

app/(screens)/
├── settings/
│   ├── ai-backend-settings.tsx
│   └── mlx-models.tsx
└── chat/
    └── [topicId].tsx         # Updated with handlers

packages/
├── lama.mlx/                 # MLX module (existing)
└── lama.core/                # Core handlers (from ../lama.core)
```

---

**Status**: Ready for Implementation
**Next Step**: Begin Phase 1 - Foundation
