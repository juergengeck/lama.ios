# AI Coding Assistant: VSCode APIs vs Lama's Architecture

## VSCode Extension APIs for AI Assistants

VSCode provides four primary APIs for building AI assistants:

### 1. Language Model API
**Purpose**: Direct programmatic access to LLMs for custom AI-powered features

**Key Methods**:
```typescript
// Select and send requests to language models
const models = await vscode.lm.selectChatModels();
const response = await model.sendRequest(messages, options);

// Build prompts
const messages = [
  vscode.LanguageModelChatMessage.User("Write a function"),
  vscode.LanguageModelChatMessage.Assistant("Here's the code...")
];
```

**Capabilities**:
- Access to GPT-4o, Claude 3.5 Sonnet, o1, etc.
- Streaming responses with rate limiting
- Can be used in any extension feature: code actions, hover providers, custom views, debuggers
- Consent handling and quota management

**Integration**: Works within any VSCode extension feature, not limited to chat UI

### 2. Chat Participant API
**Purpose**: Create specialized `@`-mentioned assistants in the chat panel

**Registration**:
```typescript
// In package.json
"chatParticipants": [{
  "id": "myAssistant",
  "name": "myAssistant",
  "description": "Helps with coding tasks"
}]

// In extension code
const participant = vscode.chat.createChatParticipant(
  "myAssistant",
  handler
);
```

**Capabilities**:
- Rich responses: Markdown, code blocks, buttons, file trees, progress indicators
- Slash commands: `/teach`, `/explain`, `/fix`, etc.
- Follow-up suggestions after each response
- Access to conversation history
- Tool calling integration
- Full VSCode API access (file manipulation, command execution)

**Message Flow**:
1. User types `@myAssistant do something`
2. Handler receives prompt and context
3. Handler processes request (often using Language Model API)
4. Stream rich response back to chat panel

### 3. Language Model Tool API
**Purpose**: Extend agent mode with domain-specific tools

**Tool Definition**:
```typescript
const tool = vscode.lm.registerTool("myTool", {
  invoke: async (input, token) => {
    // Perform operation
    // Has full access to VSCode extension APIs
    return result;
  }
});
```

**Capabilities**:
- Automatic invocation by agents based on user intent
- Explicit invocation via `#myTool` mentions
- Runs in extension host process
- Full access to VSCode APIs for deep editor integration
- Distributed via VSCode Marketplace

### 4. MCP (Model Context Protocol) Tool
**Purpose**: Integrate external services using standardized protocol

**Characteristics**:
- Runs outside VSCode (no extension API access)
- Configurable via JSON or programmatically
- Supports local and remote deployment
- Reusable across different MCP clients (not VSCode-specific)
- Automatic tool invocation in agent mode

## Lama's Current Architecture

### AI/LLM Integration ✅ COMPLETE

**Claude SDK Integration** (`lama.core/services/claude.ts`):
```typescript
import Anthropic from '@anthropic-ai/sdk';

// Full Claude API client with streaming
client.messages.create({
  model: "claude-3-5-sonnet-20241022",
  messages: conversationHistory,
  stream: true
});
```

**Multi-Provider LLM Manager** (`lama.core/services/llm-manager.ts` - 1000+ lines):
- Ollama HTTP client integration
- LM Studio support
- Claude service orchestration
- Model management and configuration
- Streaming chat responses via `onChatStream` events
- MCP integration hooks

**Services**:
- `claude.ts` - Anthropic SDK client
- `ollama.ts` - Ollama HTTP client (local/remote)
- `lmstudio.ts` - LM Studio client
- Full streaming support with callbacks

### Chat UI Components ✅ COMPLETE

**React Native Components** (`lama/src/components/chat/`):
- `Chat.tsx` (1000+ lines) - Main chat interface
- `MessageList.tsx` (500+ lines) - Real-time message rendering
- `InputToolbar.tsx` (400+ lines) - Input with file attachments
- `ChatMessageItem.tsx` (500+ lines) - Individual message display
- `AIModelSelector.tsx` - AI model selection UI
- `ThinkingView.tsx` (300+ lines) - AI processing visualization
- `ThinkingIndicator.tsx` - Loading indicator
- `TopicList.tsx` (1000+ lines) - Chat list view

**Chat Hooks** (`lama/src/hooks/chat/`):
- `topicHooks.ts` (500+ lines) - Topic creation, message handling
- `useChatMessages.ts` - Message fetching and real-time updates
- `useAITopics.ts` - AI conversation management
- `useChatModel.ts` - Chat model state management
- `useMessageAttachments.ts` - File attachment handling
- `useTopicParticipants.ts` - Participant tracking

**Features**:
- Real-time message syncing via ONE.core
- Support for AI and human conversations
- Message attachments and file sharing
- Markdown rendering support
- Group and one-to-one conversations
- Thinking/processing indicators for AI responses

### Tool System & Function Calling ✅ COMPLETE

**MCP Infrastructure** (`lama.core/services/mcp/`):

**Tool Definitions** (`tool-definitions.ts`):
```typescript
// Chat operations
send_message, get_messages, list_topics

// Contact management
get_contacts, search_contacts

// Connections
list_connections, create_invitation

// LLM control
list_models, load_model

// AI assistant
create_ai_topic, generate_ai_response
```

**Tool Executor** (`tool-executor.ts`):
- Business logic execution for each tool
- Integration with ONE.core models
- Async operation handling

**MCP Server** (lama.electron):
- Exposes lama as MCP server for external clients
- Claude Code can connect via `/ide`
- Full access to conversations, contacts, AI capabilities
- Stdio transport (Node.js only)

**MCP Client** (lama.electron):
- Connects to external MCP servers (filesystem, shell, etc.)
- Process spawning for server management
- Server configuration stored in ONE.core

### File System Access ✅ COMPLETE

**React Native Expo APIs**:
- `expo-file-system` - File reading/writing
- `expo-document-picker` - File selection
- `expo-image-manipulator` - Image processing
- `react-native-fs` - Native file system access

**ONE.core Storage**:
- `storeArrayBufferAsBlob()` - Store files in ONE.core
- Attachment system for message files
- Content-addressed storage pattern

**MCP Filesystem Access**:
- Via `@modelcontextprotocol/server-filesystem`
- Integrated into tool execution system

### AI Conversation Architecture ✅ SOPHISTICATED

**AIAssistantHandler** (`lama.core/handlers/AIAssistantHandler.ts`):
```typescript
class AIAssistantHandler {
  init() // Initialize AI system with available models
  processMessage() // Handle user messages in AI topics
  setDefaultModel() // User selects AI model, creates default chats
  ensureAIContactForModel() // Register AI personality in contacts
  scanExistingConversations() // Discover existing AI topics
}
```

**Component Hierarchy**:
```
AIAssistantHandler (orchestrator)
├── AIContactManager - Creates/manages AI Person/Profile/Someone objects
├── AITopicManager - Manages AI-specific topic associations
├── AITaskManager - Handles IoM (Internet of Me) task association
├── AIPromptBuilder - Constructs context-aware prompts
│   └── Integrates ContextEnrichmentService
└── AIMessageProcessor - Message processing and streaming
    ├── Queues messages during initialization
    ├── Invokes LLM via LLMManager
    ├── Handles streaming responses
    ├── Posts messages to ONE.core topic channel
    └── Triggers topic analysis via AITaskManager
```

**Message Flow**:
```
User sends message → InputToolbar captures text
                  → Chat component calls handler
                  → AIMessageProcessor queues if needed
                  → Prompts via AIPromptBuilder
                  → LLMManager invokes AI service
                  → Streams response to UI
                  → Posts to ONE.core ChannelManager
                  → Topic analysis triggers
                  → UI updates in real-time
```

## Comparison: VSCode APIs vs Lama

| Feature | VSCode Extension API | Lama Current State | Status |
|---------|---------------------|-------------------|--------|
| **LLM Access** | Language Model API | `@anthropic-ai/sdk`, LLMManager | ✅ Complete |
| **Chat UI** | Chat Participant API | Full React Native chat components | ✅ Complete |
| **Streaming Responses** | Built into Language Model API | Streaming via onChatStream events | ✅ Complete |
| **Tool Calling** | Language Model Tool API | MCP infrastructure with tool-definitions | ✅ Complete |
| **File Operations** | Via VSCode workspace APIs | expo-file-system, ONE.core blobs | ✅ Complete |
| **Rich Responses** | Markdown, code blocks, buttons | Markdown rendering, message types | ✅ Complete |
| **Model Selection** | User selects in chat dropdown | AIModelSelector component | ✅ Complete |
| **Context Management** | Conversation history API | AIPromptBuilder, ContextEnrichmentService | ✅ Complete |
| **Multi-Provider** | Single provider (GitHub Copilot models) | Ollama, Claude, LM Studio | ✅ Superior |
| **Local-First** | Cloud-dependent | Fully local with P2P sync | ✅ Superior |
| **Code Editing Tools** | Full workspace edit APIs | ❌ Not implemented | ⚠️ Missing |
| **LSP Integration** | Native VSCode LSP | ❌ Not implemented | ⚠️ Missing |
| **Test Execution** | Task/test runner APIs | ❌ Not implemented | ⚠️ Missing |
| **Codebase Indexing** | Native file search APIs | ❌ Not implemented | ⚠️ Missing |
| **Diff/Patch Generation** | VSCode diff editor | ❌ Not implemented | ⚠️ Missing |

## What's Missing for Full AI Coding Assistant

### 1. Code-Specific MCP Tools (CRITICAL)

**File Operations Tools**:
```typescript
// In lama.core/services/mcp/tool-definitions.ts
{
  name: "read_file",
  description: "Read contents of a file",
  inputSchema: {
    path: "string",
    encoding?: "utf-8" | "base64"
  }
}

{
  name: "write_file",
  description: "Write or create a file",
  inputSchema: {
    path: "string",
    content: "string",
    createDirs?: boolean
  }
}

{
  name: "edit_file",
  description: "Apply diff/patch to existing file",
  inputSchema: {
    path: "string",
    oldString: "string",
    newString: "string"
  }
}

{
  name: "search_files",
  description: "Search codebase for pattern",
  inputSchema: {
    pattern: "string",
    fileGlob?: "string",
    caseSensitive?: boolean
  }
}
```

**Code Execution Tools**:
```typescript
{
  name: "run_command",
  description: "Execute shell command (sandboxed)",
  inputSchema: {
    command: "string",
    cwd?: "string",
    timeout?: number
  }
}

{
  name: "run_tests",
  description: "Execute test suite",
  inputSchema: {
    testPath?: "string",
    pattern?: "string"
  }
}
```

**Codebase Analysis Tools**:
```typescript
{
  name: "list_files",
  description: "List files matching pattern",
  inputSchema: {
    glob: "string",
    exclude?: "string[]"
  }
}

{
  name: "get_file_structure",
  description: "Get directory tree structure",
  inputSchema: {
    path: "string",
    maxDepth?: number
  }
}

{
  name: "find_definition",
  description: "Find symbol definition (basic grep-based)",
  inputSchema: {
    symbol: "string",
    fileType?: "string"
  }
}
```

### 2. Claude Agent SDK Integration (RECOMMENDED)

**Current**: Lama uses `@anthropic-ai/sdk` directly
**Enhancement**: Add `@anthropic-ai/claude-agent-sdk`

**Benefits**:
- Persistent agent memory across conversations
- Built-in tool orchestration
- Multi-turn reasoning capabilities
- Agent-specific configuration

**Integration Point**: `lama.core/services/claude-agent.ts`
```typescript
import { Agent } from '@anthropic-ai/claude-agent-sdk';

export class ClaudeAgentService {
  private agent: Agent;

  async initialize() {
    this.agent = new Agent({
      model: 'claude-3-5-sonnet-20241022',
      tools: this.mcpTools, // Use existing MCP tool definitions
      systemPrompt: this.buildSystemPrompt()
    });
  }

  async processMessage(message: string, context: AIContext) {
    return this.agent.chat(message, {
      context: await this.buildContext(context)
    });
  }
}
```

### 3. Codebase Indexing (IMPORTANT)

**Challenge**: React Native app may have limited access to user's codebase

**Solution Options**:

**Option A - Desktop Only** (lama.electron):
- Full file system access via Node.js
- Build index using `glob` + `ripgrep`
- Store index in ONE.core
- Sync to mobile as metadata only

**Option B - Workspace Selection**:
- User selects workspace folder via document picker
- Index only selected workspace
- Use React Native file system APIs
- Store index in ONE.core

**Option C - Remote Indexing**:
- Run indexing service on desktop/server
- Mobile app connects via MCP
- Server handles code search operations

**Implementation** (`lama.core/services/codebase-indexer.ts`):
```typescript
export class CodebaseIndexer {
  async indexWorkspace(rootPath: string) {
    // Traverse directory tree
    // Extract symbols, imports, exports
    // Build searchable index
    // Store in ONE.core
  }

  async searchCode(query: string, options?: SearchOptions) {
    // Search indexed codebase
    // Return results with context
  }

  async findDefinition(symbol: string) {
    // Locate symbol definition
    // Return file path and line number
  }
}
```

### 4. Security Sandbox (CRITICAL for Code Execution)

**Problem**: Running arbitrary code is dangerous

**Solution**: Implement execution sandbox

**Implementation** (`lama.core/services/sandbox-executor.ts`):
```typescript
export class SandboxExecutor {
  async executeCommand(
    command: string,
    options: {
      timeout: number;
      allowedCommands?: string[];
      workingDir: string;
    }
  ): Promise<ExecutionResult> {
    // Validate command against whitelist
    // Execute in isolated process/container
    // Apply timeout limits
    // Capture stdout/stderr
    // Return results safely
  }
}
```

**Security Controls**:
- Command whitelist (npm, git, test runners only)
- File system access restrictions
- Network isolation options
- Timeout enforcement
- Resource limits (CPU, memory)

### 5. LSP Integration (NICE TO HAVE)

**Challenge**: Language Server Protocol typically requires desktop environment

**Options**:

**Option A - Desktop Only**:
- Run LSP servers in lama.electron
- Expose as MCP tools
- Mobile clients use via remote MCP

**Option B - Cloud LSP**:
- Third-party LSP service (GitHub Copilot, SourceGraph)
- Lama connects via API

**Option C - Skip LSP**:
- Use simpler heuristics (grep-based search)
- Good enough for most coding assistant tasks

### 6. Diff/Patch Generation

**Implementation** (`lama.core/services/diff-generator.ts`):
```typescript
import * as diff from 'diff';

export class DiffGenerator {
  generatePatch(
    originalContent: string,
    newContent: string
  ): string {
    return diff.createPatch('file', originalContent, newContent);
  }

  applyPatch(
    originalContent: string,
    patch: string
  ): string {
    const result = diff.applyPatch(originalContent, patch);
    if (!result) throw new Error('Patch application failed');
    return result;
  }

  // For Edit tool style replacements
  replaceString(
    content: string,
    oldString: string,
    newString: string
  ): string {
    if (!content.includes(oldString)) {
      throw new Error('Old string not found in content');
    }
    return content.replace(oldString, newString);
  }
}
```

## Implementation Roadmap

### Phase 1: Code Operation MCP Tools (Week 1-2)
1. Add file operation tools to `lama.core/services/mcp/tool-definitions.ts`
2. Implement tool executors in `tool-executor.ts`
3. Test with existing AI conversation system
4. Add security validation

**Files to Modify**:
- `lama.core/services/mcp/tool-definitions.ts`
- `lama.core/services/mcp/tool-executor.ts`
- `lama.core/services/mcp/types.ts`

### Phase 2: File System Integration (Week 2-3)
1. Create workspace selection UI (React Native)
2. Implement file tree browser component
3. Add file reader/writer services
4. Test file operations end-to-end

**New Components**:
- `lama/src/components/workspace/WorkspaceSelector.tsx`
- `lama/src/components/workspace/FileTree.tsx`
- `lama/src/services/workspace/FileSystemService.ts`

### Phase 3: Claude Agent SDK Integration (Week 3-4)
1. Install `@anthropic-ai/claude-agent-sdk`
2. Create `ClaudeAgentService` in lama.core
3. Integrate with existing AIAssistantHandler
4. Test persistent memory and multi-turn reasoning

**New Files**:
- `lama.core/services/claude-agent.ts`
- `lama.core/handlers/AgentAssistantHandler.ts`

### Phase 4: Security Sandbox (Week 4-5)
1. Implement command whitelist
2. Create sandboxed executor
3. Add timeout enforcement
4. Test with safe commands (npm, git)

**New Files**:
- `lama.core/services/sandbox-executor.ts`
- `lama.core/services/command-validator.ts`

### Phase 5: Codebase Indexing (Week 5-6)
1. Design index schema for ONE.core
2. Implement directory traversal
3. Extract symbols and imports
4. Build search functionality
5. Test performance with large codebases

**New Files**:
- `lama.core/services/codebase-indexer.ts`
- `lama.core/services/code-search.ts`
- `lama.core/models/codebase/` (ONE.core models for index)

### Phase 6: Testing & Refinement (Week 6-7)
1. End-to-end testing with real coding tasks
2. Performance optimization
3. Security audit
4. Documentation

### Phase 7: UI Enhancements (Week 7-8)
1. Code syntax highlighting in chat
2. Inline diff viewer
3. File attachment improvements
4. Command palette for quick actions

**New Components**:
- `lama/src/components/chat/CodeBlock.tsx` (with syntax highlighting)
- `lama/src/components/chat/DiffViewer.tsx`
- `lama/src/components/chat/FileAttachmentCard.tsx`

## Key Advantages of Lama's Architecture

### 1. Platform Agnostic Core
- All AI logic in `lama.core` (platform-agnostic TypeScript)
- React Native, Electron, Browser can all use same handlers
- No VSCode dependency

### 2. Local-First with P2P Sync
- No cloud required for basic operation
- Conversations sync across devices via ONE.core
- Privacy-preserving architecture

### 3. Multi-Provider LLM Support
- Already supports Ollama, Claude, LM Studio
- Easy to add more providers
- User can choose local vs cloud models

### 4. Extensible MCP Infrastructure
- Standard protocol for tool calling
- Can connect to external MCP servers
- Can expose lama as MCP server

### 5. Sophisticated Context Management
- AIPromptBuilder for context-aware prompts
- ContextEnrichmentService for semantic enhancement
- Topic analysis for knowledge extraction

### 6. Real-Time Collaboration Ready
- Built on ONE.core's P2P foundation
- Multiple users can interact with same AI topic
- Message sync automatically handled

## Conclusion

**Lama is ~85% complete** for embedding a full AI coding assistant:

✅ **Complete**:
- Claude SDK integration
- Multi-provider LLM support
- Full chat UI with streaming
- MCP tool infrastructure
- File system access
- Context-aware AI conversations
- Real-time synchronization

⚠️ **Missing** (15%):
- Code-specific MCP tools (file operations, search)
- Claude Agent SDK integration
- Codebase indexing
- Security sandbox for code execution
- LSP integration (optional)
- Diff/patch generation

**Estimated Time to Full AI Coding Assistant**: 6-8 weeks

**Key Advantage**: Unlike VSCode extensions (locked to VSCode), lama's architecture works on mobile, desktop, and web. It's a truly cross-platform AI coding assistant with local-first capabilities.
