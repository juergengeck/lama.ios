/**
 * agent.core - Platform-agnostic AI agent orchestration with persistent memory
 *
 * Exports core components for building autonomous AI agents with:
 * - Multi-step reasoning (ReACT pattern)
 * - Tool integration
 * - Persistent knowledge management via memory.core/cube.core
 * - Streaming progress updates
 */

// Type exports
export type * from './types/agent-types.js';
export type * from './types/tool-types.js';

// Utility exports
export { JSONExtractor } from './utils/JSONExtractor.js';

// Tool exports
export { ToolRegistry } from './tools/ToolRegistry.js';

// Re-export specific types that are commonly used
export type {
  AgentExecutionConfig,
  AgentExecutionResult,
  AgentCallbacks,
  ReasoningStep,
  ToolInvocation,
  ToolResult
} from './types/agent-types.js';

export type {
  ToolDefinition,
  ToolInputSchema,
  ToolExecutionContext,
  ToolExecutionResult,
  IToolRegistry
} from './types/tool-types.js';
