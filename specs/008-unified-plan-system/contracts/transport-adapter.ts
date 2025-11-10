/**
 * TransportAdapter Contract
 *
 * This is the renderer-side (client-side) interface that all transport
 * adapters must implement. It provides a consistent API for React components
 * to invoke operations regardless of the underlying transport mechanism.
 *
 * Implementations:
 * - IPCTransportAdapter (Electron ipcRenderer)
 * - HTTPTransportAdapter (fetch API)
 * - WebWorkerTransportAdapter (postMessage)
 * - ReactNativeBridgeTransportAdapter (NativeModules)
 * - StdioTransportAdapter (stdin/stdout for testing/scripting)
 */

/**
 * Base transport adapter interface
 */
export interface TransportAdapter {
  /**
   * Invoke a plan operation
   *
   * @param operation - Operation name in domain:method format (e.g., 'chat:sendMessage')
   * @param request - Request payload (will be validated by backend)
   * @returns Promise resolving to response payload
   * @throws Error if operation fails or transport error occurs
   *
   * @example
   * ```typescript
   * const adapter = new IPCTransportAdapter();
   * const result = await adapter.invoke<SendMessageRequest, SendMessageResponse>(
   *   'chat:sendMessage',
   *   { topicId: 'abc', content: 'Hello' }
   * );
   * console.log(result.messageId); // 'msg-123'
   * ```
   */
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;

  /**
   * Subscribe to events (optional)
   *
   * Some transports may support event subscriptions for real-time updates.
   * This is OPTIONAL and may not be implemented by all adapters.
   *
   * @param event - Event name to subscribe to
   * @param callback - Callback function to handle event data
   * @returns Unsubscribe function (optional)
   *
   * @example
   * ```typescript
   * const unsubscribe = adapter.subscribe?.('message:received', (data) => {
   *   console.log('New message:', data);
   * });
   *
   * // Later...
   * unsubscribe?.();
   * ```
   */
  subscribe?(event: string, callback: (data: any) => void): (() => void) | void;
}

/**
 * IPC Transport Adapter (Electron)
 *
 * Uses Electron's ipcRenderer to communicate with main process.
 * Assumes window.electronAPI.invoke() is available via preload script.
 */
export interface IPCTransportAdapter extends TransportAdapter {
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;
}

/**
 * HTTP Transport Adapter (Browser/Thin Client)
 *
 * Uses fetch API to communicate with HTTP server.
 * Supports authentication via Bearer token.
 */
export interface HTTPTransportAdapter extends TransportAdapter {
  /**
   * Base URL for HTTP API server
   */
  readonly baseUrl: string;

  /**
   * Optional authentication token
   */
  token?: string;

  /**
   * Set authentication token for subsequent requests
   */
  setToken(token: string): void;

  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;
}

/**
 * WebWorker Transport Adapter (Browser)
 *
 * Uses postMessage to communicate with Web Worker.
 * Worker runs PlanRegistry and ONE.core in separate thread.
 */
export interface WebWorkerTransportAdapter extends TransportAdapter {
  /**
   * Web Worker instance
   */
  readonly worker: Worker;

  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;

  /**
   * Terminate the worker
   */
  terminate(): void;
}

/**
 * React Native Bridge Transport Adapter (Mobile)
 *
 * Uses native modules (Turbo Modules) to communicate with backend.
 * Supports streaming via pull-based AsyncIterator.
 */
export interface ReactNativeBridgeTransportAdapter extends TransportAdapter {
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;

  /**
   * Invoke a streaming operation
   *
   * Returns AsyncIterableIterator that pulls chunks from native module.
   *
   * @param operation - Streaming operation name
   * @param request - Request payload
   * @returns AsyncIterableIterator yielding response chunks
   *
   * @example
   * ```typescript
   * const adapter = new ReactNativeBridgeTransportAdapter();
   *
   * for await (const chunk of adapter.invokeStream('ai:generateStream', { prompt: 'Hello' })) {
   *   console.log('Chunk:', chunk);
   * }
   * ```
   */
  invokeStream<TRequest = any, TChunk = any>(
    operation: string,
    request: TRequest
  ): AsyncIterableIterator<TChunk>;
}

/**
 * stdio Transport Adapter (CLI/Testing)
 *
 * Uses stdin/stdout for JSON-based communication.
 * Primarily for testing and scripting scenarios.
 */
export interface StdioTransportAdapter extends TransportAdapter {
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;
}

/**
 * Transport adapter configuration
 */
export interface TransportAdapterConfig {
  /**
   * Transport type
   */
  type: 'ipc' | 'http' | 'webworker' | 'react-native' | 'stdio';

  /**
   * HTTP-specific options
   */
  http?: {
    baseUrl: string;
    token?: string;
  };

  /**
   * WebWorker-specific options
   */
  webworker?: {
    workerUrl: string;
  };

  /**
   * stdio-specific options
   */
  stdio?: {
    command?: string;
    args?: string[];
  };
}

/**
 * Transport adapter factory
 *
 * Creates appropriate transport adapter based on configuration.
 *
 * @param config - Transport adapter configuration
 * @returns TransportAdapter instance
 *
 * @example
 * ```typescript
 * // Electron
 * const adapter = createTransportAdapter({ type: 'ipc' });
 *
 * // HTTP thin client
 * const adapter = createTransportAdapter({
 *   type: 'http',
 *   http: { baseUrl: 'http://localhost:3000', token: 'abc123' }
 * });
 *
 * // Browser with Web Worker
 * const adapter = createTransportAdapter({
 *   type: 'webworker',
 *   webworker: { workerUrl: '/worker.js' }
 * });
 * ```
 */
export function createTransportAdapter(config: TransportAdapterConfig): TransportAdapter;
