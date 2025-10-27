# Integration Plan Summary: lama.mlx + lama.core

## 📋 Overview

**Objective**: Integrate Apple MLX Framework (@lama/mlx) and lama.core handlers to enable on-device AI with unified business logic.

**Documentation**: See `INTEGRATION_PLAN.md` for complete details.

---

## 🎯 Key Goals

1. ✅ **On-Device AI** - Privacy-first LLM inference using Apple MLX
2. ✅ **Unified Interface** - Abstract multiple LLM backends (llama.rn, MLX, APIs)
3. ✅ **Business Logic** - Use lama.core handlers for transport-agnostic operations
4. ✅ **Backward Compatible** - Existing llama.rn continues to work

---

## 🏗️ Architecture

### Current State
```
AppModel
├── LLMManager (llama.rn only)
└── AIAssistantModel
```

### Target State
```
AppModel
├── LLMBackendRegistry
│   ├── LlamaRNBackend (existing, wrapped)
│   └── MLXBackend (new, Apple MLX)
└── LamaCoreHandlers
    ├── AIHandler (chat, models, API keys)
    └── TopicAnalysisHandler (keywords, subjects, summaries)
```

---

## 📦 New Components

### 1. Backend Abstraction Layer

**`src/models/ai/LLMBackend.ts`** - Interface
```typescript
interface LLMBackend {
  init(): Promise<void>;
  chat(messages, modelId?): Promise<string>;
  chatWithAnalysis(messages, modelId?, options?): Promise<{response, analysis}>;
  getAvailableModels(): LLMModel[];
  setDefaultModel(modelId): Promise<void>;
}
```

**`src/models/ai/backends/LlamaRNBackend.ts`** - Wraps existing LLMManager

**`src/models/ai/backends/MLXBackend.ts`** - Uses @lama/mlx

**`src/models/ai/LLMBackendRegistry.ts`** - Manages backends

### 2. lama.core Integration

**`src/models/ai/handlers/index.ts`**
```typescript
class LamaCoreHandlers {
  aiHandler: AIHandler;              // From @lama/core
  topicAnalysisHandler: TopicAnalysisHandler;  // From @lama/core
}
```

### 3. AppModel Updates

```typescript
class AppModel {
  // New
  private llmBackendRegistry: LLMBackendRegistry;
  private lamaCoreHandlers: LamaCoreHandlers;

  // Public API
  getAIHandler(): AIHandler;
  getTopicAnalysisHandler(): TopicAnalysisHandler;
  switchLLMBackend(backendId: 'llamarn' | 'mlx'): Promise<void>;
}
```

---

## 🚀 Implementation Phases

### Phase 1: Foundation (Week 1)
- [x] Plan created ✓
- [ ] Create LLMBackend interface
- [ ] Implement LlamaRNBackend adapter
- [ ] Implement MLXBackend
- [ ] Create LLMBackendRegistry
- [ ] Integrate lama.core handlers
- [ ] Update AppModel

### Phase 2: iOS Native (Week 2)
- [ ] Add @lama/mlx to package.json
- [ ] Add @lama/core to package.json
- [ ] Update ios/Podfile with MLX
- [ ] Run pod install
- [ ] Add Swift files to Xcode
- [ ] Configure bridging header
- [ ] Build and fix issues

### Phase 3: UI (Week 3)
- [ ] Backend selection screen
- [ ] MLX model selection screen
- [ ] Update chat screens to use handlers
- [ ] Add streaming UI
- [ ] Add error handling

### Phase 4: Testing (Week 4)
- [ ] Unit tests for backends
- [ ] Integration tests for handlers
- [ ] Device testing (iPhone 12+)
- [ ] Performance profiling
- [ ] Memory testing
- [ ] Battery testing

---

## 🎨 User Experience

### Settings Flow

```
Settings
└── AI Backend
    ├── llama.rn (Cross-Platform) [Default]
    └── Apple MLX (On-Device, iOS Only)
        └── Model Selection
            ├── LLaMA 3.2 3B (2.1 GB)
            ├── Phi-2 (1.7 GB)
            └── Qwen 2.5 (2.0 GB)
```

### Chat Flow

```
User sends message
    ↓
AppModel.getAIHandler()
    ↓
AIHandler.chat() [from @lama/core]
    ↓
Active LLMBackend (llama.rn OR MLX)
    ↓
Streaming response to UI
```

---

## 📊 Benefits

### For Users
- 🔒 **Privacy** - On-device AI, no data sent to servers
- 📱 **Offline** - Works without internet
- 💰 **Free** - Zero API costs
- ⚡ **Fast** - 30-40 tokens/sec on iPhone 15 Pro

### For Developers
- 🎯 **Clean Architecture** - Backend abstraction
- 🔄 **Pluggable** - Easy to add new backends
- 🧪 **Testable** - Clear interfaces
- 📦 **lama.core** - Reusable business logic

---

## ⚠️ Important Notes

### Platform Support
- **iOS**: ✅ Full support (llama.rn + MLX)
- **Android**: ⚠️ llama.rn only (MLX is iOS-only)
- **Web**: ⚠️ Future consideration

### Requirements
- **iOS**: 15.0+
- **Device**: iPhone 12+ recommended
- **RAM**: 6GB+ for best performance
- **Storage**: 2-4 GB for models

### Migration
- ✅ **No Breaking Changes** - Existing code continues to work
- ✅ **Opt-In** - MLX is optional, users can enable in settings
- ✅ **Fallback** - Defaults to llama.rn if MLX fails

---

## 🔧 Quick Start Commands

### Installation
```bash
# Install packages
npm install

# Add dependencies (auto-linked)
# @lama/mlx and @lama/core already in packages/

# iOS setup
cd ios
pod install
cd ..

# Add Swift files to Xcode (manual step in Xcode)
```

### Testing
```bash
# Run tests
npm test

# Build iOS
npm run build:ios

# Run on device
npm run ios
```

---

## 📚 Documentation

### Main Docs
- **INTEGRATION_PLAN.md** - Complete integration plan (this summary)
- **packages/lama.mlx/README.md** - MLX module API reference
- **packages/lama.mlx/QUICKSTART.md** - 5-minute setup guide
- **packages/lama.mlx/ARCHITECTURE.md** - System architecture

### lama.core Docs
- **../lama.core/README.md** - Handler documentation
- **../lama.core/handlers/AIHandler.ts** - AI handler source
- **../lama.core/handlers/TopicAnalysisHandler.ts** - Analysis handler source

---

## ✅ Success Criteria

### Technical
- [x] lama.mlx module created
- [ ] Backend abstraction implemented
- [ ] lama.core handlers integrated
- [ ] iOS build succeeds
- [ ] Both backends work
- [ ] Tests pass
- [ ] Memory < 3GB
- [ ] Battery < 2%/hour

### User Experience
- [ ] Backend switching works
- [ ] Model download progress shown
- [ ] Streaming feels instant
- [ ] Error messages clear
- [ ] No UI freezing

---

## 🎯 Next Actions

### Immediate
1. Review this plan with team
2. Begin Phase 1 implementation
3. Create feature branch: `feature/mlx-integration`

### First PR
1. LLMBackend interface
2. Backend implementations
3. LLMBackendRegistry
4. Unit tests

### Second PR
1. lama.core handler integration
2. AppModel updates
3. Integration tests

### Third PR
1. UI components
2. Settings screens
3. E2E tests

---

**Status**: ✅ Plan Complete, Ready to Start
**Owner**: Development Team
**Timeline**: 4 weeks
**Risk**: Low (backward compatible, incremental)

See `INTEGRATION_PLAN.md` for full details.
