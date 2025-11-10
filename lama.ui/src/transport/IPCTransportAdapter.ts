/**
 * IPCTransportAdapter - Electron renderer-side IPC transport
 *
 * Provides transport from React UI to Electron main process using
 * window.electronAPI (exposed via preload script).
 *
 * Usage:
 * ```typescript
 * const adapter = new IPCTransportAdapter();
 * const result = await adapter.invoke('chat:sendMessage', { ... });
 * ```
 */

import type { TransportAdapter, OperationResponse } from './TransportAdapter.js';

/**
 * ElectronAPI interface (exposed via preload script)
 */
interface ElectronAPI {
  invoke(operation: string, request: any): Promise<OperationResponse<any>>;
  on?(channel: string, callback: (data: any) => void): () => void;
}

/**
 * IPC Transport Adapter (Renderer Process)
 *
 * Communicates with Electron main process via IPC.
 */
export class IPCTransportAdapter implements TransportAdapter {
  private electronAPI: ElectronAPI;

  constructor() {
    // Access electronAPI from window (exposed by preload script)
    if (typeof window === 'undefined' || !(window as any).electronAPI) {
      throw new Error(
        'IPCTransportAdapter requires window.electronAPI to be exposed via preload script'
      );
    }

    this.electronAPI = (window as any).electronAPI;
  }

  /**
   * Invoke a plan operation via IPC
   *
   * @param operation - Operation name (domain:method)
   * @param request - Request payload
   * @returns Promise resolving to response
   * @throws Error if operation fails
   */
  async invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const response = await this.electronAPI.invoke(operation, request);

    if (!response.success) {
      const error = new Error(response.error?.message || 'Operation failed');
      (error as any).code = response.error?.code;
      (error as any).details = response.error?.details;
      throw error;
    }

    return response.result as TResponse;
  }

  /**
   * Subscribe to events from main process (optional)
   *
   * @param event - Event name
   * @param callback - Event handler
   * @returns Unsubscribe function
   */
  subscribe(event: string, callback: (data: any) => void): () => void {
    if (!this.electronAPI.on) {
      throw new Error('Event subscription not supported by electronAPI');
    }

    return this.electronAPI.on(event, callback);
  }
}
