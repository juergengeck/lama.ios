/**
 * TransportAdapter - Renderer-side transport abstraction
 *
 * This interface provides a consistent API for React components to invoke
 * operations regardless of the underlying transport mechanism (IPC, HTTP,
 * WebWorker, React Native bridge, etc.).
 *
 * All transport adapters must implement this interface.
 */

/**
 * Base transport adapter interface
 */
export interface TransportAdapter {
  /**
   * Invoke a plan operation
   *
   * @param operation - Operation name in domain:method format
   * @param request - Request payload
   * @returns Promise resolving to OperationResponse with success/error info
   */
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<OperationResponse<TResponse>>;

  /**
   * Subscribe to events (optional)
   *
   * Some transports may support event subscriptions for real-time updates.
   * This is OPTIONAL and may not be implemented by all adapters.
   *
   * @param event - Event name to subscribe to
   * @param callback - Callback function to handle event data
   * @returns Unsubscribe function (optional)
   */
  subscribe?(event: string, callback: (data: any) => void): (() => void) | void;
}

/**
 * Standard response format from backend
 */
export interface OperationResponse<T> {
  success: boolean;
  result?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, any>;
    stack?: string;
  };
}
