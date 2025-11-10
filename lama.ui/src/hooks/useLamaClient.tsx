/**
 * useLamaClient - React hook for accessing LAMA operations
 *
 * Provides type-safe access to all plan operations through the transport layer.
 * Works with any transport adapter (IPC, HTTP, WebWorker, React Native).
 *
 * Usage:
 * ```typescript
 * const client = useLamaClient();
 * const result = await client.chat.exportHistory({ topicId, format: 'json' });
 * ```
 */

import React, { createContext, useContext, ReactNode } from 'react';
import type { TransportAdapter } from '../transport/TransportAdapter.js';

/**
 * Transport context
 */
const TransportContext = createContext<TransportAdapter | null>(null);

/**
 * Transport provider component
 *
 * Wrap your app with this provider and pass the transport adapter.
 *
 * @example
 * ```typescript
 * import { IPCTransportAdapter } from './transport/IPCTransportAdapter';
 *
 * const adapter = new IPCTransportAdapter();
 *
 * <TransportProvider adapter={adapter}>
 *   <App />
 * </TransportProvider>
 * ```
 */
export function TransportProvider({
  adapter,
  children
}: {
  adapter: TransportAdapter;
  children: ReactNode;
}) {
  return (
    <TransportContext.Provider value={adapter}>
      {children}
    </TransportContext.Provider>
  );
}

/**
 * Chat client interface
 */
interface ChatClient {
  /**
   * Export topic history
   */
  exportHistory: (request: {
    topicId: string;
    format: 'json' | 'markdown' | 'html';
  }) => Promise<{
    data: string;
    filename: string;
  }>;

  /**
   * Send message (future)
   */
  sendMessage?: (request: {
    topicId: string;
    content: string;
    attachments?: string[];
  }) => Promise<{
    messageId: string;
    timestamp: number;
  }>;

  /**
   * Get history (future)
   */
  getHistory?: (request: {
    topicId: string;
    limit?: number;
    before?: string;
  }) => Promise<{
    messages: Array<{
      messageId: string;
      content: string;
      author: string;
      timestamp: number;
      attachments?: string[];
    }>;
    hasMore: boolean;
    nextCursor?: string;
  }>;
}

/**
 * LAMA client interface
 */
export interface LamaClient {
  /**
   * Chat operations
   */
  chat: ChatClient;

  /**
   * Raw invoke method (for operations not yet wrapped)
   */
  invoke: <TRequest, TResponse>(
    operation: string,
    request: TRequest
  ) => Promise<TResponse>;
}

/**
 * useLamaClient hook
 *
 * Returns a type-safe client for invoking LAMA operations.
 *
 * @throws Error if used outside TransportProvider
 */
export function useLamaClient(): LamaClient {
  const adapter = useContext(TransportContext);

  if (!adapter) {
    throw new Error('useLamaClient must be used within TransportProvider');
  }

  return {
    chat: {
      exportHistory: async (request) => {
        return adapter.invoke('chat:exportHistory', request);
      },

      sendMessage: async (request) => {
        return adapter.invoke('chat:sendMessage', request);
      },

      getHistory: async (request) => {
        return adapter.invoke('chat:getHistory', request);
      }
    },

    invoke: async (operation, request) => {
      return adapter.invoke(operation, request);
    }
  };
}

/**
 * Hook for subscribing to events (if transport supports it)
 */
export function useLamaEvents(
  event: string,
  callback: (data: any) => void
): void {
  const adapter = useContext(TransportContext);

  React.useEffect(() => {
    if (!adapter || !adapter.subscribe) {
      return;
    }

    const unsubscribe = adapter.subscribe(event, callback);

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [adapter, event, callback]);
}
