# CLAUDE.md

Quick reference for working with agent.core. See `../specs/009-agent-core/` for detailed specifications.

## Overview

`agent.core` is a platform-agnostic AI agent orchestration library for LAMA that enables:
- Multi-step autonomous reasoning (ReACT pattern)
- Persistent knowledge management via memory.core and cube.core
- Streaming LLM responses with tool integration
- Platform-agnostic design (works in Node.js, browser, Electron)

**Key Differentiator**: Unlike ephemeral agent frameworks, agent.core provides AI assistants with persistent identity and shared knowledge through ONE.core's content-addressed storage.

## Commands

```bash
# Build the package
npm run build

# Watch mode (rebuilds on file changes)
npm run watch

# Clean build artifacts
npm run clean
```

## Architecture

### Layer Structure

```
src/
├── plans/          → AgentPlan (main orchestration)
├── providers/      → LLM provider abstractions (Ollama, Claude, LM Studio)
├── tools/          → Tool registry, executor, and built-in tools
├── conversation/   → Context management, caching, compaction
├── knowledge/      → Bridge to memory.core/cube.core for persistent memory
├── streaming/      → Streaming callbacks and adapters
├── types/          → TypeScript type definitions
└── utils/          → JSON extraction, error handling
```

### Core Principles

1. **Platform-Agnostic**: No Node.js, Electron, or browser-specific imports
2. **Dependency Injection**: All dependencies injected via constructor
3. **Fail Fast**: No fallbacks or silent failures - throw errors
4. **Code Extraction**: Reuses proven patterns from lama.core

### Key Components

**AgentPlan** (`plans/AgentPlan.ts`)
- Main orchestration class for multi-step agent execution
- Implements ReACT pattern (Reasoning, Action, Observation)
- Integrates with LLMProvider, ToolRegistry, ConversationManager, KnowledgeManager
- Enforces iteration limits to prevent infinite loops
- Emits streaming callbacks for progress updates

**KnowledgeManager** (`knowledge/KnowledgeManager.ts`)
- Bridges agent.core with memory.core and cube.core
- Handles knowledge extraction (concepts → SubjectAssembly)
- Handles knowledge retrieval (keywords → Jaccard search)
- Handles dimensional queries (who/when/where → CubeObjects)

**Built-in Tools** (`tools/built-in/`)
- **StoreKnowledgeTool**: Stores learned concepts as SubjectAssembly objects
- **RetrieveKnowledgeTool**: Searches subjects using Jaccard similarity
- **QueryKnowledgeTool**: Multi-dimensional queries via cube.core

**ToolExecutor** (`tools/ToolExecutor.ts`)
- Extracts tool calls from LLM responses using brace-counting JSON parser
- Validates parameters against tool schemas
- Executes tools and injects results back into conversation
- Handles recursive refinement when LLM provides malformed tool calls

**ConversationManager** (`conversation/ConversationManager.ts`)
- Manages conversation history and context windows
- Implements TTL caching (default: 5 seconds) for recent history
- Automatically compacts conversation when approaching context limit
- Stores important facts as SubjectAssembly during compaction
- Supports serialization/deserialization to ONE.core

## Data Flow

### Standard Agent Execution

```
User Request
    ↓
AgentPlan.execute(task)
    ↓
ConversationManager.loadContext() → Load from ONE.core if resuming
    ↓
KnowledgeManager.retrieveRelevantSubjects() → Inject into context
    ↓
Loop (until task complete or max iterations):
    ├── LLMProvider.chat() → Reasoning step
    ├── ToolExecutor.extractToolCalls() → Parse LLM response
    ├── ToolRegistry.executeTool() → Execute tool
    │   ├── StoreKnowledgeTool → SubjectAssembly via memory.core
    │   ├── RetrieveKnowledgeTool → Jaccard search
    │   ├── QueryKnowledgeTool → Dimensional query
    │   └── Custom tools
    ├── ConversationManager.addMessage() → Add result to context
    └── Check context window → Compact if needed
    ↓
ConversationManager.save() → Persist to ONE.core
    ↓
Return result
```

### Knowledge Storage Flow

```
Agent learns concept → StoreKnowledgeTool(name, keywords, description)
    ↓
KnowledgeManager.storeSubject()
    ↓
memory.core MemoryPlan.createSubject() → SubjectAssembly
    ↓
ONE.core storeVersionedObject()
    ↓
SubjectIndex.addSubject() → Update in-memory index
    ↓
[Optional] cube.core CubeStorage.store() → Add dimensional metadata
    ↓
Channel.postToChannel() → CHUM sync to peers
```

### Knowledge Retrieval Flow

```
Agent needs knowledge → RetrieveKnowledgeTool(keywords, limit)
    ↓
KnowledgeManager.retrieveSubjects()
    ↓
SubjectIndex.search() → O(1) keyword lookup
    ↓
Jaccard similarity calculation → Relevance scoring
    ↓
Return top N subjects to agent
```

## Module System

- ES modules with `.js` extensions in imports (TypeScript outputs to .js)
- Package exports configured for specific subpaths (plans/*, tools/*, etc.)
- All imports from ONE.core use full paths: `@refinio/one.core/lib/util/type-checks.js`
- Peer dependencies on `@refinio/one.core` and `@memory/core`

## Code Extraction Sources

This package extracts and refactors code from lama.core:

1. **Streaming** from `lama.core/services/ollama.ts:120-429`
2. **Tool Calling** from `lama.core/services/llm-manager.ts:702-874`
3. **Context Management** from `lama.core/models/ai/AIPromptBuilder.ts`
4. **Provider Interface** from `lama.core/services/llm-manager.ts:1-289`

All extracted code is LAMA's original implementation - zero third-party agent framework code.

## Important Notes

- SHA256Hash and SHA256IdHash are branded string types from ONE.core
- No fallbacks or mitigations - fail fast and throw errors
- TypeScript strict mode is disabled (strict: false) for rapid prototyping
- Built-in tools are automatically registered when KnowledgeManager is injected

## Integration with LAMA

AgentPlan integrates with existing plan system:

```typescript
import { AgentPlan } from '@agent/core/plans/AgentPlan.js';
import { KnowledgeManager } from '@agent/core/knowledge/KnowledgeManager.js';

// In ChatPlan or other consumer
export class ChatPlan {
  private agentPlan: AgentPlan;

  constructor(
    private nodeOneCore: any,
    private llmProvider: LLMProvider,
    private knowledgeManager: KnowledgeManager
  ) {
    this.agentPlan = new AgentPlan(
      llmProvider,
      toolRegistry,
      conversationManager,
      knowledgeManager // Enables persistent memory
    );
  }

  async generateAIResponse(params: { prompt: string }) {
    return await this.agentPlan.execute({
      task: params.prompt,
      onReasoningStep: (step) => this.emitProgress(step)
    });
  }
}
```

## Persistent Memory Features

**What makes agent.core unique**:

1. **AI Identity**: Agents have persistent identity (Person entity) with associated knowledge
2. **Subject Boundaries**: Store knowledge as SubjectAssembly, retrieve on-demand (80% context reduction)
3. **Shared Knowledge**: SubjectAssembly objects created once, referenced across conversations
4. **Dimensional Organization**: Query by who/when/where/project using cube.core
5. **Social Learning**: Group channels enable knowledge sharing, P2P channels enforce isolation
6. **Auditable Provenance**: SubjectSource tracking shows who created/modified knowledge

## References

- **Specification**: `../specs/009-agent-core/spec.md`
- **Extraction Plan**: `../specs/009-agent-core/extraction-plan.md`
- **Vision Document**: `../specs/009-agent-core/lama-vision.md`
