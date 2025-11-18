/**
 * Tool-related type definitions for agent.core
 *
 * Platform-agnostic types for tool registration, definition, and execution.
 */

/**
 * Tool definition with typed schema and execution function
 */
export interface ToolDefinition {
  /** Unique tool name */
  name: string;

  /** Human-readable description (helps LLM understand when to use) */
  description: string;

  /** Input parameter schema */
  inputSchema: ToolInputSchema;

  /** Tool execution function */
  execute: ToolExecutionFunction;

  /** Whether tool supports streaming results (default: false) */
  streaming?: boolean;

  /** Tool category (for organization) */
  category?: 'knowledge' | 'action' | 'query' | 'custom';
}

/**
 * Tool input schema (JSON Schema-like)
 */
export interface ToolInputSchema {
  /** Schema type (always "object" for tools) */
  type: 'object';

  /** Required parameter names */
  required?: string[];

  /** Parameter definitions */
  properties: Record<string, ToolParameterSchema>;

  /** Additional metadata */
  [key: string]: any;
}

/**
 * Individual parameter schema
 */
export interface ToolParameterSchema {
  /** Parameter type */
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';

  /** Parameter description */
  description?: string;

  /** Default value */
  default?: any;

  /** Enum values (for string types) */
  enum?: string[];

  /** Array item schema (for array types) */
  items?: ToolParameterSchema;

  /** Object properties (for object types) */
  properties?: Record<string, ToolParameterSchema>;

  /** Additional constraints */
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

/**
 * Tool execution function signature
 */
export type ToolExecutionFunction = (
  params: Record<string, any>,
  context?: ToolExecutionContext
) => Promise<ToolExecutionResult> | ToolExecutionResult;

/**
 * Context provided to tool during execution
 */
export interface ToolExecutionContext {
  /** Execution ID for tracking */
  executionId: string;

  /** Current conversation/topic ID (if applicable) */
  conversationId?: string;

  /** User/agent identity (if applicable) */
  userId?: string;

  /** Abort signal for cancellation */
  signal?: AbortSignal;

  /** Additional context data */
  [key: string]: any;
}

/**
 * Tool execution result
 */
export interface ToolExecutionResult {
  /** Success or error */
  success: boolean;

  /** Result data (if successful) */
  data?: any;

  /** Error message (if failed) */
  error?: string;

  /** Human-readable message for LLM */
  message?: string;

  /** Structured metadata */
  metadata?: Record<string, any>;
}

/**
 * Tool registry interface
 */
export interface IToolRegistry {
  /** Register a tool */
  register(tool: ToolDefinition): void;

  /** Unregister a tool */
  unregister(name: string): boolean;

  /** Get tool by name */
  getTool(name: string): ToolDefinition | undefined;

  /** List all registered tools */
  listTools(): ToolDefinition[];

  /** Check if tool exists */
  hasTool(name: string): boolean;

  /** Execute a tool */
  executeTool(
    name: string,
    params: Record<string, any>,
    context?: ToolExecutionContext
  ): Promise<ToolExecutionResult>;
}

/**
 * Tool call extracted from LLM response
 */
export interface ParsedToolCall {
  /** Tool name */
  tool: string;

  /** Tool parameters */
  parameters?: Record<string, any>;

  /** Raw JSON string (for debugging) */
  raw?: string;
}
