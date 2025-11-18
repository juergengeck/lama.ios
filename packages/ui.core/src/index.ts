/**
 * @lama/ui-core
 * Platform-agnostic UI infrastructure for LAMA
 *
 * Exports:
 * - Contexts (PlansContext, etc.)
 * - Types (LAMAPlans, LLMConfig, etc.)
 * - Transport adapters (IPC, HTTP, Stdio)
 * - Routing infrastructure
 */

// Contexts
export * from './contexts/PlansContext.js';

// Types
export * from './types/plans.js';
export * from './types/llm.js';

// Transport
export * from './transport/TransportAdapter.js';
export * from './transport/HTTPTransportAdapter.js';
export * from './transport/IPCTransportAdapter.js';
export * from './transport/StdioTransportAdapter.js';

// Routing
export * from './routing/index.js';
