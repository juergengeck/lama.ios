/**
 * Operation Type Definitions
 *
 * This file contains TypeScript type definitions and Zod schemas
 * for all plan operations in the Unified Plan System.
 *
 * Organization:
 * - Chat operations (chat:*)
 * - Topic analysis operations (topicAnalysis:*)
 * - AI operations (ai:*)
 * - Conversation operations (conversation:* - coordination plans)
 *
 * Each operation has:
 * 1. Zod schema for request (runtime validation)
 * 2. TypeScript type for request (compile-time type checking)
 * 3. Zod schema for response
 * 4. TypeScript type for response
 */

import { z } from 'zod';

// ============================================================================
// Chat Operations (chat:*)
// ============================================================================

/**
 * chat:sendMessage - Send a message to a topic
 */
export const SendMessageRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  content: z.string().min(1, 'Message content cannot be empty'),
  attachments: z.array(z.string()).optional().describe('Array of SHA256Hash<BLOB>'),
});

export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const SendMessageResponseSchema = z.object({
  messageId: z.string().describe('SHA256IdHash<Message>'),
  timestamp: z.number().int().positive().describe('Unix timestamp (ms)'),
});

export type SendMessageResponse = z.infer<typeof SendMessageResponseSchema>;

/**
 * chat:getHistory - Get message history for a topic
 */
export const GetHistoryRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  limit: z.number().int().positive().max(200).optional().default(50),
  before: z.string().optional().describe('Cursor for pagination (SHA256IdHash<Message>)'),
});

export type GetHistoryRequest = z.infer<typeof GetHistoryRequestSchema>;

export const GetHistoryResponseSchema = z.object({
  messages: z.array(z.object({
    messageId: z.string().describe('SHA256IdHash<Message>'),
    content: z.string(),
    author: z.string().describe('SHA256IdHash<Person>'),
    timestamp: z.number().int().positive(),
    attachments: z.array(z.string()).optional(),
  })),
  hasMore: z.boolean(),
  nextCursor: z.string().optional().describe('Cursor for next page'),
});

export type GetHistoryResponse = z.infer<typeof GetHistoryResponseSchema>;

/**
 * chat:exportHistory - Export topic history in various formats
 */
export const ExportHistoryRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  format: z.enum(['json', 'markdown', 'html']).default('json'),
});

export type ExportHistoryRequest = z.infer<typeof ExportHistoryRequestSchema>;

export const ExportHistoryResponseSchema = z.object({
  data: z.string().describe('Exported content as string'),
  filename: z.string().describe('Suggested filename with extension'),
});

export type ExportHistoryResponse = z.infer<typeof ExportHistoryResponseSchema>;

// ============================================================================
// Topic Analysis Operations (topicAnalysis:*)
// ============================================================================

/**
 * topicAnalysis:analyze - Analyze a topic or message for keywords
 */
export const AnalyzeRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  messageId: z.string().optional().describe('SHA256IdHash<Message> - analyze specific message'),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const AnalyzeResponseSchema = z.object({
  keywords: z.array(z.object({
    keyword: z.string(),
    relevance: z.number().min(0).max(1).describe('Relevance score 0-1'),
  })),
  topics: z.array(z.object({
    topic: z.string(),
    confidence: z.number().min(0).max(1),
  })),
});

export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

// ============================================================================
// AI Operations (ai:*)
// ============================================================================

/**
 * ai:generateResponse - Generate AI response (non-streaming)
 */
export const GenerateResponseRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  context: z.any().optional().describe('Optional context from topic analysis'),
  systemPrompt: z.string().optional(),
});

export type GenerateResponseRequest = z.infer<typeof GenerateResponseRequestSchema>;

export const GenerateResponseResponseSchema = z.object({
  messageId: z.string().describe('SHA256IdHash<Message> of generated response'),
  content: z.string(),
  timestamp: z.number().int().positive(),
});

export type GenerateResponseResponse = z.infer<typeof GenerateResponseResponseSchema>;

/**
 * ai:generateStream - Generate AI response (streaming)
 *
 * Returns AsyncIterableIterator<string> with content chunks.
 * Response schema represents individual chunks.
 */
export const GenerateStreamRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  context: z.any().optional().describe('Optional context from topic analysis'),
  systemPrompt: z.string().optional(),
});

export type GenerateStreamRequest = z.infer<typeof GenerateStreamRequestSchema>;

// Streaming response - each chunk
export const GenerateStreamChunkSchema = z.object({
  content: z.string().describe('Content chunk'),
  done: z.boolean().optional().describe('True if this is the final chunk'),
});

export type GenerateStreamChunk = z.infer<typeof GenerateStreamChunkSchema>;

// ============================================================================
// Conversation Operations (conversation:* - Coordination Plans)
// ============================================================================

/**
 * conversation:sendWithAnalysis - Send message + analyze + optionally generate AI response
 *
 * This is a coordination plan that orchestrates:
 * 1. chat:sendMessage
 * 2. topicAnalysis:analyze
 * 3. ai:generateResponse (optional)
 */
export const ConversationRequestSchema = z.object({
  topicId: z.string().describe('SHA256IdHash<Topic>'),
  content: z.string().min(1),
  attachments: z.array(z.string()).optional(),
  triggerAI: z.boolean().default(false).describe('Whether to generate AI response'),
  systemPrompt: z.string().optional().describe('Optional system prompt for AI'),
});

export type ConversationRequest = z.infer<typeof ConversationRequestSchema>;

export const ConversationResponseSchema = z.object({
  chatResult: SendMessageResponseSchema,
  analysis: AnalyzeResponseSchema,
  aiResponse: GenerateResponseResponseSchema.optional().describe('Only if triggerAI was true'),
});

export type ConversationResponse = z.infer<typeof ConversationResponseSchema>;

// ============================================================================
// Error Types
// ============================================================================

/**
 * Standard error codes used across all operations
 */
export const ERROR_CODES = {
  // Validation errors
  VALIDATION_ERROR: 'VALIDATION_ERROR',

  // Not found errors
  TOPIC_NOT_FOUND: 'TOPIC_NOT_FOUND',
  MESSAGE_NOT_FOUND: 'MESSAGE_NOT_FOUND',
  USER_NOT_FOUND: 'USER_NOT_FOUND',

  // Authorization errors
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_TOKEN: 'INVALID_TOKEN',

  // Plan errors
  UNKNOWN_OPERATION: 'UNKNOWN_OPERATION',
  OPERATION_FAILED: 'OPERATION_FAILED',

  // Internal errors
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES];

/**
 * Standard error response
 */
export interface PlanErrorResponse {
  code: ErrorCode;
  message: string;
  details?: Record<string, any>;
  stack?: string; // Only in development mode
}

// ============================================================================
// Operation Registry
// ============================================================================

/**
 * Operation registry mapping operation names to schemas
 *
 * Used for:
 * - Runtime validation
 * - Type inference
 * - Documentation generation
 * - Client SDK generation
 */
export const OPERATION_SCHEMAS = {
  // Chat operations
  'chat:sendMessage': {
    request: SendMessageRequestSchema,
    response: SendMessageResponseSchema,
    streaming: false,
  },
  'chat:getHistory': {
    request: GetHistoryRequestSchema,
    response: GetHistoryResponseSchema,
    streaming: false,
  },
  'chat:exportHistory': {
    request: ExportHistoryRequestSchema,
    response: ExportHistoryResponseSchema,
    streaming: false,
  },

  // Topic analysis operations
  'topicAnalysis:analyze': {
    request: AnalyzeRequestSchema,
    response: AnalyzeResponseSchema,
    streaming: false,
  },

  // AI operations
  'ai:generateResponse': {
    request: GenerateResponseRequestSchema,
    response: GenerateResponseResponseSchema,
    streaming: false,
  },
  'ai:generateStream': {
    request: GenerateStreamRequestSchema,
    response: GenerateStreamChunkSchema, // Per-chunk schema
    streaming: true,
  },

  // Conversation operations (coordination plans)
  'conversation:sendWithAnalysis': {
    request: ConversationRequestSchema,
    response: ConversationResponseSchema,
    streaming: false,
  },
} as const;

/**
 * Type-safe operation name
 */
export type OperationName = keyof typeof OPERATION_SCHEMAS;

/**
 * Extract request type for an operation
 */
export type OperationRequest<T extends OperationName> =
  z.infer<typeof OPERATION_SCHEMAS[T]['request']>;

/**
 * Extract response type for an operation
 */
export type OperationResponse<T extends OperationName> =
  z.infer<typeof OPERATION_SCHEMAS[T]['response']>;

/**
 * Type-safe client interface
 *
 * @example
 * ```typescript
 * const client: PlanClient = {
 *   invoke: async (operation, request) => {
 *     // Type-safe invocation
 *     return adapter.invoke(operation, request);
 *   }
 * };
 *
 * // Usage with type inference
 * const result = await client.invoke('chat:sendMessage', {
 *   topicId: 'abc',
 *   content: 'Hello'
 * }); // TypeScript knows result type is SendMessageResponse
 * ```
 */
export interface PlanClient {
  invoke<T extends OperationName>(
    operation: T,
    request: OperationRequest<T>
  ): Promise<OperationResponse<T>>;
}
