/**
 * Core type definitions for agent.core
 *
 * Platform-agnostic types for agent orchestration, execution, and state management.
 */

/**
 * Agent execution configuration
 */
export interface AgentExecutionConfig {
  /** The task/prompt for the agent to execute */
  task: string;

  /** Maximum reasoning iterations (default: 10) */
  maxIterations?: number;

  /** Timeout in milliseconds (default: 300000 = 5 minutes) */
  timeout?: number;

  /** Enable/disable specific tools (default: all enabled) */
  enabledTools?: string[];

  /** Additional context to inject into conversation */
  context?: Record<string, any>;

  /** Streaming callbacks for real-time progress */
  callbacks?: AgentCallbacks;
}

/**
 * Streaming callbacks for agent execution progress
 */
export interface AgentCallbacks {
  /** Called for each reasoning step */
  onReasoningStep?: (step: ReasoningStep) => void;

  /** Called when agent invokes a tool */
  onToolInvocation?: (invocation: ToolInvocation) => void;

  /** Called when tool execution completes */
  onToolResult?: (result: ToolResult) => void;

  /** Called when agent completes task */
  onComplete?: (result: AgentExecutionResult) => void;

  /** Called on errors during execution */
  onError?: (error: AgentError) => void;

  /** Called with progress updates (percentage) */
  onProgress?: (progress: number) => void;
}

/**
 * Single reasoning step in agent execution loop
 */
export interface ReasoningStep {
  /** Step number (1-based) */
  stepNumber: number;

  /** Reasoning content from LLM */
  content: string;

  /** Tools invoked in this step (if any) */
  toolInvocations?: ToolInvocation[];

  /** Timestamp when step started */
  timestamp: number;

  /** Duration in milliseconds */
  duration?: number;
}

/**
 * Tool invocation request from agent
 */
export interface ToolInvocation {
  /** Unique execution ID for tracking */
  executionId: string;

  /** Tool name */
  toolName: string;

  /** Tool parameters */
  parameters: Record<string, any>;

  /** Timestamp when invoked */
  timestamp: number;

  /** Status (pending, executing, completed, failed) */
  status: 'pending' | 'executing' | 'completed' | 'failed';
}

/**
 * Tool execution result
 */
export interface ToolResult {
  /** Matches ToolInvocation.executionId */
  executionId: string;

  /** Tool name */
  toolName: string;

  /** Success or error */
  status: 'success' | 'error';

  /** Result data (if successful) */
  result?: any;

  /** Error message (if failed) */
  error?: string;

  /** Execution duration in milliseconds */
  duration: number;

  /** Timestamp when completed */
  timestamp: number;
}

/**
 * Final agent execution result
 */
export interface AgentExecutionResult {
  /** Final response from agent */
  response: string;

  /** Number of reasoning iterations */
  iterations: number;

  /** Total execution time in milliseconds */
  executionTime: number;

  /** Tools invoked during execution */
  toolsUsed: string[];

  /** Token usage summary */
  tokenUsage?: TokenUsage;

  /** Full execution trace (for debugging) */
  trace?: AgentExecutionTrace;

  /** Whether execution completed successfully */
  success: boolean;
}

/**
 * Token usage tracking
 */
export interface TokenUsage {
  /** Tokens in prompts */
  promptTokens: number;

  /** Tokens in completions */
  completionTokens: number;

  /** Total tokens */
  totalTokens: number;

  /** Estimated cost (if provider supports it) */
  estimatedCost?: number;
}

/**
 * Complete execution trace for debugging
 */
export interface AgentExecutionTrace {
  /** All reasoning steps */
  steps: ReasoningStep[];

  /** All tool invocations */
  toolInvocations: ToolInvocation[];

  /** All tool results */
  toolResults: ToolResult[];

  /** Errors encountered (if any) */
  errors: AgentError[];

  /** Execution metadata */
  metadata: {
    startTime: number;
    endTime?: number;
    totalDuration?: number;
    maxIterations: number;
    actualIterations: number;
  };
}

/**
 * Agent-specific error
 */
export interface AgentError {
  /** Error type */
  type: 'max_iterations' | 'timeout' | 'tool_error' | 'llm_error' | 'unknown';

  /** Error message */
  message: string;

  /** Original error (if wrapped) */
  cause?: Error;

  /** Step number when error occurred */
  step?: number;

  /** Tool that failed (if tool_error) */
  tool?: string;

  /** Timestamp */
  timestamp: number;
}

/**
 * Agent state during execution
 */
export interface AgentState {
  /** Current step number */
  currentStep: number;

  /** Maximum allowed iterations */
  maxIterations: number;

  /** Start time */
  startTime: number;

  /** Whether agent is currently executing */
  isExecuting: boolean;

  /** Accumulated token usage */
  tokenUsage: TokenUsage;

  /** Execution trace */
  trace: AgentExecutionTrace;
}
