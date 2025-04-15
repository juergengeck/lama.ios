# LlamaRN Implementation Plan

## Overview

This document outlines the implementation plan for updating all application code to use the new consolidated LlamaRN API. The goal is to ensure a consistent interface from the native code through to the application code.

## Changes Completed

1. ✅ Updated TypeScript definitions in `llama-rn/index.d.ts` to reflect all native capabilities
2. ✅ Modified JavaScript implementation in `llama-rn/index.js` to use direct native method names
3. ✅ Updated `one.core/src/system/llama-rn.ts` to support the new interface
4. ✅ Enhanced `one.core/src/system/LlamaModule.ts` to expose new API methods while maintaining compatibility
5. ✅ Updated `one.core/src/system/react-native-llama.ts` to re-export all available methods
6. ✅ Created comprehensive documentation in `one.core/doc/LlamaRN.md`

## Application Code Updates Required

### Files to Modify

The following files need to be updated to use the new API:

- [ ] `src/models/AIModel.ts` - Updates for context creation and management
- [ ] `src/services/AIService.ts` - Updates for model initialization and completion
- [ ] `src/screens/Chat/ChatAI.tsx` - Updates for chat interfaces
- [ ] `src/components/ModelSelector.tsx` - Updates for model information loading
- [ ] `src/utils/llm.ts` - Updates for utility functions
- [ ] Any other files importing from `@refinio/one.core/system/react-native-llama`

### Proposed Changes

1. **Context Management Updates**

```typescript
// Old approach
const context = await initLlama(config);

// New approach
// Use a deterministic ID based on timestamp or persistent storage
const contextId = Date.now();
const context = await initContext(contextId, config);
```

2. **Model Information Updates**

```typescript
// Old approach
const info = await loadLlamaModelInfo(modelPath);

// New approach
const info = await modelInfo(modelPath);
```

3. **Context Cleanup Updates**

```typescript
// Old approach
await releaseAllLlama();

// New approach - explicit context releases
await context.release();

// Or for application shutdown
await releaseAllContexts();
```

4. **Additional Features Integration**

```typescript
// Add chat template formatting
const formattedPrompt = await context.getFormattedChat(
  JSON.stringify(messages),
  chatTemplate
);

// Add session persistence if needed
await context.saveSession(sessionPath, 2048);
await context.loadSession(sessionPath);

// Add embeddings support for semantic search
const embeddings = await context.embedding(query);
```

## Implementation Strategy

### Phase 1: Dependency Updates

1. Update ONE Core dependency to the latest version with the new API
2. Rebuild the application to verify that the previous interface still works (backcompat)
3. Update TypeScript types in application code to use the new interfaces

### Phase 2: Core Services Migration

1. Identify and update key AI service classes to use the new API
2. Implement context ID management and tracking
3. Add explicit context cleanup in service lifecycle methods

### Phase 3: UI Components Migration

1. Update UI components to use new features like progress reporting
2. Add additional error handling for the expanded API surface
3. Expose new capabilities in the UI where appropriate

### Phase 4: Legacy Code Removal

1. Remove any legacy workarounds previously used for missing features
2. Clean up old interface usage throughout the codebase
3. Final audit to confirm no legacy API usage remains

## Testing Strategy

### Unit Tests

1. Create tests for each new API method to validate behavior
2. Verify error handling for boundary conditions
3. Test context management and resource cleanup

### Integration Tests

1. Test complete AI interaction flows with the new API
2. Verify context creation and management across app lifecycle
3. Test memory usage patterns with multiple contexts

### Performance Tests

1. Measure startup time with the new API
2. Compare inference speed with old vs. new implementation
3. Benchmark memory usage during typical usage scenarios

### Error Recovery Tests

1. Test app behavior when contexts exceed memory limits
2. Verify proper cleanup on app termination
3. Test recovery from model loading failures

## Migration Timeline

1. **Week 1**: Core API implementation (completed)
2. **Week 2**: Application services migration
3. **Week 3**: UI components migration
4. **Week 4**: Testing and stabilization
5. **Week 5**: Final cleanup and documentation updates

## Risk Assessment

1. **Memory Management**: The explicit context IDs might lead to contexts not being properly released. Mitigation: Add centralized context tracking.

2. **Backward Compatibility**: Some edge cases might not be covered by the compatibility layer. Mitigation: Comprehensive testing of all flows.

3. **Performance Impact**: The new API might have different performance characteristics. Mitigation: Performance benchmarking before and after.

4. **Native Dependencies**: Older versions of the native module might not support all new methods. Mitigation: Version detection and graceful degradation.

## Success Metrics

1. No increase in crash rate after deployment
2. Reduced memory usage due to better context management
3. Simplified code due to direct access to native features
4. Increased developer productivity with consistent API

## Conclusion

This implementation plan provides a structured approach to migrating all application code to the new consolidated LlamaRN API. By following this plan, we ensure a smooth transition with minimal disruption while unlocking access to the full range of native capabilities. 