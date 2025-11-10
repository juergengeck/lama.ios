# code.core Implementation Status

## ✅ Completed (Phase 1: Foundation)

### Architecture & Setup
- ✅ **Package structure** - Following chat.core/trust.core patterns
- ✅ **Dependency chain** - code.core → lama.core → one.core/one.models
- ✅ **Build configuration** - tsconfig.json, package.json, .gitignore
- ✅ **Compiles successfully** - No errors

### Type Definitions (`types/`)
- ✅ **file-types.ts** - FileSystemAdapter interface, FileEntry, FileStats, FileEdit, errors
- ✅ **workspace-types.ts** - WorkspaceConfig, WorkspaceMetadata, ProjectInfo
- ✅ **search-types.ts** - CodeIndex, SymbolLocation, SearchResult, IndexStats
- ✅ **tool-types.ts** - MCP tool definitions, SecurityPolicy, command execution types

### Utilities (`utils/`)
- ✅ **path-utils.ts** - Path normalization, validation, security checks
- ✅ **glob-matcher.ts** - Glob pattern matching (using micromatch), language detection
- ✅ **security-validator.ts** - Security policy enforcement, command validation

### Services (`services/`)
- ✅ **DiffGenerator.ts** -
  - Unified diff generation/application
  - String replacement (Edit tool style)
  - Multi-edit support
  - Context extraction
  - Indent-preserving replace
  - Preview mode

- ✅ **FileSystemService.ts** -
  - High-level file operations
  - Security validation
  - Atomic writes (temp file + rename)
  - Recursive file listing with glob filtering
  - Directory tree generation
  - Edit file support (using DiffGenerator)

### Documentation
- ✅ **CLAUDE.md** - Comprehensive architecture documentation
  - Correct dependency chain
  - Integration with lama.core's AI features (AIPromptBuilder, ContextEnrichmentService, TopicAnalysis)
  - Using ONE.core for storage and AI memory
  - MCP tool registration patterns
  - Security considerations

## ⏳ Remaining Work (Phase 2: Core Services)

### Services to Implement
- ⏳ **SandboxExecutor.ts** - Safe command execution with security controls
- ⏳ **CodebaseIndexer.ts** - Codebase indexing and search
- ⏳ **CodeSearchService.ts** - Symbol lookup, find references, find definitions

### Models (`models/`)
- ⏳ **Workspace.ts** - Workspace management
- ⏳ **CodeFile.ts** - File metadata
- ⏳ **CodeIndex.ts** - Search index persistence

### MCP Tools (`tools/`)
- ⏳ **file-tools.ts** - read_file, write_file, edit_file, delete_file, list_files
- ⏳ **search-tools.ts** - search_files, find_definition, get_file_structure
- ⏳ **execution-tools.ts** - run_command, run_tests
- ⏳ **tool-executor.ts** - Tool execution logic

### Handlers (`handlers/`)
- ⏳ **CodeAssistantHandler.ts** - Main orchestrator
  - Integrates with lama.core's AIPromptBuilder
  - Uses ContextEnrichmentService for semantic enhancement
  - Leverages topic analysis for context-aware code suggestions
  - Manages tool execution
  - Provides codebase context to AI

### ONE.core Integration
- ⏳ **recipes/** - ONE.core recipes for code models
  - CodeIndexRecipe - Persist index in ONE.core
  - WorkspaceRecipe - Workspace metadata
  - CodeFileMetadataRecipe - File metadata
  - Enable cross-device sync
  - Enable AI memory features

### Tests (`tests/`)
- ⏳ Unit tests for services
- ⏳ Integration tests for handlers
- ⏳ Mock FileSystemAdapter for testing

## Architecture Highlights

### Correct Dependency Flow
```
one.core/one.models (foundation)
    ↓
lama.core (AI/LLM + MCP + AI memory + context)
    ↓
code.core (code-specific AI assistant)
    ↓
Platform (lama.electron/lama/lama.browser)
```

### Key Integration Points with lama.core

**code.core USES lama.core's features:**

1. **AIPromptBuilder** - Context-aware prompts with codebase context
2. **ContextEnrichmentService** - Semantic enhancement of code requests
3. **TopicAnalysisHandler** - Extract subjects from code discussions
4. **LLMManager** - Multi-provider LLM execution
5. **MCP infrastructure** - Tool registration and execution framework

**Example Integration:**
```typescript
// In code.core/handlers/CodeAssistantHandler.ts
import { AIPromptBuilder } from '@lama/core/models/ai/AIPromptBuilder.js';
import { ContextEnrichmentService } from '@lama/core/services/ContextEnrichmentService.js';

export class CodeAssistantHandler {
  constructor(
    private llmManager: LLMManager,              // From lama.core
    private promptBuilder: AIPromptBuilder,       // From lama.core
    private contextService: ContextEnrichmentService  // From lama.core
  ) {}

  async processCodeRequest(request: CodeRequest, topicId: string) {
    // Build context-aware prompt using lama.core
    const prompt = await this.promptBuilder.buildPrompt({
      userMessage: request.message,
      topicId,
      includeCodeContext: true,
      includeFileStructure: true
    });

    // Enrich with codebase context
    const enrichedContext = await this.contextService.enrichContext(
      prompt,
      { codebase: await this.getCodebaseContext() }
    );

    // Execute with LLM
    return await this.llmManager.chat(enrichedContext);
  }
}
```

### AI Memory Benefits

By storing code metadata in ONE.core:
1. **Cross-device sync** - Code context follows you across devices
2. **AI remembers discussions** - Past code conversations inform future suggestions
3. **Subject-specific recommendations** - Based on topic analysis
4. **Contextual file suggestions** - AI suggests relevant files based on conversation

Example:
```typescript
// When discussing "authentication", AI automatically suggests:
// - src/auth/AuthHandler.ts
// - src/services/auth-service.ts
// - tests/auth.test.ts
// Based on previous discussions and code index
```

## Dependencies

### Runtime
```json
{
  "@lama/core": "file:../lama.core",
  "@refinio/one.core": "file:../packages/one.core",
  "@refinio/one.models": "file:../packages/one.models",
  "micromatch": "^4.0.8",
  "diff": "^7.0.0"
}
```

### Dev
```json
{
  "@types/diff": "^6.0.0",
  "@types/micromatch": "^4.0.9",
  "@types/node": "^22.10.5",
  "typescript": "^5.7.2"
}
```

## Next Steps

### Immediate (to complete code.core)
1. Implement SandboxExecutor for safe command execution
2. Implement CodebaseIndexer with symbol extraction
3. Create MCP tool definitions and executor
4. Implement CodeAssistantHandler
5. Create ONE.core recipes for persistence
6. Write tests

### Integration (after code.core complete)
1. Register code.core tools with lama.core's MCP system
2. Test end-to-end with actual AI conversations
3. Add code-specific prompts to lama.core
4. Create React Native UI components for code features (if needed)
5. Platform adapters (Electron FileSystemAdapter, React Native FileSystemAdapter)

## Estimated Timeline

- **Phase 2 (Core Services)**: 3-4 days
- **Phase 3 (MCP Tools)**: 2-3 days
- **Phase 4 (Handler + Integration)**: 2-3 days
- **Phase 5 (Tests)**: 2-3 days
- **Total**: ~10-13 days for complete code.core

## Success Criteria

### Phase 1 (Current) ✅
- [x] Package structure created
- [x] All type definitions complete
- [x] Utilities implemented
- [x] DiffGenerator and FileSystemService working
- [x] Compiles without errors
- [x] Documentation complete

### Phase 2 (Complete code.core)
- [ ] All services implemented
- [ ] MCP tools defined and functional
- [ ] CodeAssistantHandler orchestrates everything
- [ ] ONE.core recipes for persistence
- [ ] Unit tests passing
- [ ] Integration with lama.core verified

### Phase 3 (Production Ready)
- [ ] Platform adapters for Electron/React Native
- [ ] End-to-end testing with real codebases
- [ ] Performance optimization
- [ ] Security audit complete
- [ ] User documentation

## Files Created

```
code.core/
├── CLAUDE.md              ✅ Architecture documentation
├── package.json           ✅ Dependencies and scripts
├── tsconfig.json          ✅ TypeScript configuration
├── .gitignore             ✅ Git ignore rules
├── types/
│   ├── file-types.ts      ✅ File system types
│   ├── workspace-types.ts ✅ Workspace types
│   ├── search-types.ts    ✅ Search/index types
│   └── tool-types.ts      ✅ MCP tool types
├── utils/
│   ├── path-utils.ts      ✅ Path operations
│   ├── glob-matcher.ts    ✅ Glob matching
│   └── security-validator.ts ✅ Security validation
├── services/
│   ├── DiffGenerator.ts   ✅ Diff/patch generation
│   └── FileSystemService.ts ✅ File operations
├── packages/              ✅ Symlinks to one.core/one.models
└── handlers/              (empty - to be implemented)
└── models/                (empty - to be implemented)
└── tools/                 (empty - to be implemented)
└── tests/                 (empty - to be implemented)
```

## Summary

**We've successfully created the foundation of code.core** with the correct architecture:
- code.core **extends** lama.core (not the other way around)
- Leverages lama.core's AI memory, context enrichment, and topic analysis
- Uses ONE.core for storage to enable cross-device sync and AI memory
- Follows established patterns from chat.core and trust.core
- Compiles successfully with zero errors

The foundation is solid and ready for Phase 2 implementation.
