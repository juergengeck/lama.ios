/**
 * IPC Transport Contract (Electron)
 *
 * This defines the contract between Electron main process (backend) and
 * renderer process (frontend) for the IPC transport implementation.
 *
 * The IPC transport uses a single universal handler that routes all
 * operations through the plan registry, rather than individual handlers
 * per operation.
 */

import type { AuthContext, PlanContext } from './plan-registry';

/**
 * IPC Transport Plan (Main Process)
 *
 * Backend implementation that registers IPC handlers and routes to plan registry.
 */
export interface IPCTransportPlan {
  /**
   * Start the IPC transport
   *
   * Registers universal IPC handler: 'plan:invoke'
   *
   * @example
   * ```typescript
   * const transport = new IPCTransportPlan(registry);
   * await transport.start();
   *
   * // Now renderer can call:
   * // ipcRenderer.invoke('plan:invoke', 'chat:sendMessage', { ... })
   * ```
   */
  start(): Promise<void>;

  /**
   * Stop the IPC transport
   *
   * Removes IPC handlers
   */
  stop(): Promise<void>;

  /**
   * Extract auth context from Electron session
   *
   * @param event - IPC event from ipcMain.handle callback
   * @returns Auth context for authenticated user
   */
  extractAuthContext(event: Electron.IpcMainInvokeEvent): Promise<AuthContext>;
}

/**
 * IPC Request
 *
 * Universal IPC request format sent from renderer to main process.
 */
export interface IPCRequest<TPayload = any> {
  /**
   * Operation name in domain:method format
   */
  operation: string;

  /**
   * Request payload (validated by plan registry)
   */
  request: TPayload;
}

/**
 * IPC Response (Success)
 *
 * Successful response from main process to renderer.
 */
export interface IPCSuccessResponse<TResult = any> {
  success: true;
  result: TResult;
}

/**
 * IPC Response (Error)
 *
 * Error response from main process to renderer.
 */
export interface IPCErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, any>;
    stack?: string;
  };
}

/**
 * IPC Response (Union)
 */
export type IPCResponse<TResult = any> =
  | IPCSuccessResponse<TResult>
  | IPCErrorResponse;

/**
 * IPC Handler Signature
 *
 * Type signature for the universal IPC handler registered by IPCTransportPlan.
 *
 * @example
 * ```typescript
 * // Main process
 * ipcMain.handle('plan:invoke', async (event, operation, request) => {
 *   const auth = await extractAuthContext(event);
 *   const context: PlanContext = { auth, requestId: uuid(), timestamp: Date.now() };
 *
 *   try {
 *     const result = await registry.invoke(operation, request, context);
 *     return { success: true, result };
 *   } catch (error) {
 *     return { success: false, error: formatError(error) };
 *   }
 * });
 * ```
 */
export type IPCHandler = (
  event: Electron.IpcMainInvokeEvent,
  operation: string,
  request: any
) => Promise<IPCResponse>;

/**
 * Preload Script API
 *
 * API exposed to renderer process via contextBridge in preload script.
 *
 * This is what renderer code accesses via window.electronAPI.
 */
export interface ElectronAPI {
  /**
   * Invoke a plan operation
   *
   * @param operation - Operation name (domain:method)
   * @param request - Request payload
   * @returns Promise resolving to operation response
   *
   * @example
   * ```typescript
   * // Renderer process
   * const result = await window.electronAPI.invoke('chat:sendMessage', {
   *   topicId: 'abc',
   *   content: 'Hello'
   * });
   *
   * console.log(result); // { success: true, result: { messageId: '...', timestamp: ... } }
   * ```
   */
  invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<IPCResponse<TResponse>>;

  /**
   * Subscribe to events (optional)
   *
   * Listen for events from main process.
   *
   * @param channel - Event channel name
   * @param callback - Callback function to handle event
   * @returns Unsubscribe function
   *
   * @example
   * ```typescript
   * const unsubscribe = window.electronAPI.on('message:received', (data) => {
   *   console.log('New message:', data);
   * });
   *
   * // Later...
   * unsubscribe();
   * ```
   */
  on?(channel: string, callback: (data: any) => void): () => void;
}

/**
 * Preload Script Example
 *
 * Shows how to expose ElectronAPI to renderer process.
 *
 * @example
 * ```typescript
 * // preload.ts
 * import { contextBridge, ipcRenderer } from 'electron';
 *
 * contextBridge.exposeInMainWorld('electronAPI', {
 *   invoke: (operation: string, request: any) =>
 *     ipcRenderer.invoke('plan:invoke', operation, request),
 *
 *   on: (channel: string, callback: (data: any) => void) => {
 *     const listener = (_event: any, data: any) => callback(data);
 *     ipcRenderer.on(channel, listener);
 *     return () => ipcRenderer.removeListener(channel, listener);
 *   }
 * });
 * ```
 */

/**
 * Window type augmentation for TypeScript
 *
 * Declare electronAPI on Window interface for type safety in renderer.
 */
declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

/**
 * IPC Channel Names
 *
 * Standard channel names used by IPC transport.
 */
export const IPC_CHANNELS = {
  /**
   * Universal operation invocation channel
   */
  INVOKE: 'plan:invoke',

  /**
   * Event channels (prefixed)
   */
  EVENTS: {
    MESSAGE_RECEIVED: 'message:received',
    TOPIC_UPDATED: 'topic:updated',
    CONNECTION_STATUS: 'connection:status'
  }
} as const;

/**
 * IPC Transport Configuration
 */
export interface IPCTransportConfig {
  /**
   * Enable development mode features (detailed errors, stack traces)
   */
  devMode?: boolean;

  /**
   * Maximum payload size (bytes)
   */
  maxPayloadSize?: number;

  /**
   * Request timeout (milliseconds)
   */
  timeout?: number;
}

/**
 * IPC Transport Metrics
 *
 * Performance metrics for IPC transport.
 */
export interface IPCTransportMetrics {
  /**
   * Total requests handled
   */
  totalRequests: number;

  /**
   * Successful requests
   */
  successfulRequests: number;

  /**
   * Failed requests
   */
  failedRequests: number;

  /**
   * Average request duration (milliseconds)
   */
  avgDuration: number;

  /**
   * Peak memory usage (bytes)
   */
  peakMemory: number;

  /**
   * Active connections
   */
  activeConnections: number;
}
