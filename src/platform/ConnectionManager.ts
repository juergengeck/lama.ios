/**
 * Centralized Connection Manager
 * 
 * This module provides centralized connection management to prevent duplicate
 * connections, implement proper pooling, and ensure clean lifecycle management.
 * 
 * Works independently without WebSocketMonitor integration to prevent circular dependencies.
 */

import Debug from 'debug';

const debug = Debug('one:connection:manager');

// Store reference to original WebSocket before any monitoring is enabled
const OriginalWebSocket = global.WebSocket;

export interface ConnectionConfig {
  maxConnections: number;
  connectionTimeout: number;
  keepAliveInterval: number;
  retryAttempts: number;
  retryDelay: number;
}

export interface ManagedConnection {
  id: string;
  url: string;
  websocket: WebSocket;
  state: 'connecting' | 'connected' | 'disconnecting' | 'disconnected' | 'error';
  createdAt: Date;
  connectedAt?: Date;
  lastActivity?: Date;
  retryCount: number;
  keepAliveTimer?: NodeJS.Timeout;
  connectionTimer?: NodeJS.Timeout;
}

export class ConnectionManager {
  private static _instance: ConnectionManager | null = null;
  private _connections = new Map<string, ManagedConnection>();
  private _connectionsByUrl = new Map<string, Set<string>>();
  private _isShuttingDown = false;
  private _config: ConnectionConfig;

  private constructor(config?: Partial<ConnectionConfig>) {
    this._config = {
      maxConnections: 10,
      connectionTimeout: 30000,
      keepAliveInterval: 20000,
      retryAttempts: 3,
      retryDelay: 2000,
      ...config
    };

    debug('ConnectionManager initialized with config:', this._config);
  }

  public static getInstance(config?: Partial<ConnectionConfig>): ConnectionManager {
    if (!ConnectionManager._instance) {
      ConnectionManager._instance = new ConnectionManager(config);
    }
    return ConnectionManager._instance;
  }

  /**
   * Create or reuse a connection to the specified URL
   */
  public async createConnection(url: string, protocols?: string | string[]): Promise<WebSocket> {
    if (this._isShuttingDown) {
      throw new Error('ConnectionManager is shutting down');
    }

    // Check if we already have an active connection to this URL
    const existingConnections = this._connectionsByUrl.get(url);
    if (existingConnections && existingConnections.size > 0) {
      for (const connectionId of Array.from(existingConnections)) {
        const connection = this._connections.get(connectionId);
        if (connection && (connection.state === 'connected' || connection.state === 'connecting')) {
          debug('Reusing existing connection to %s: %s', url, connectionId);
          return connection.websocket;
        }
      }
    }

    // Check connection limits
    const activeConnections = Array.from(this._connections.values())
      .filter(conn => conn.state === 'connected' || conn.state === 'connecting');
    
    if (activeConnections.length >= this._config.maxConnections) {
      throw new Error(`Maximum connections (${this._config.maxConnections}) reached`);
    }

    // Create new connection
    const connectionId = `conn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    debug('Creating new connection to %s: %s', url, connectionId);

    const websocket = new OriginalWebSocket(url, protocols);
    const connection: ManagedConnection = {
      id: connectionId,
      url,
      websocket,
      state: 'connecting',
      createdAt: new Date(),
      retryCount: 0
    };

    this._connections.set(connectionId, connection);
    
    // Track by URL
    if (!this._connectionsByUrl.has(url)) {
      this._connectionsByUrl.set(url, new Set());
    }
    this._connectionsByUrl.get(url)!.add(connectionId);

    // Set up connection timeout
    connection.connectionTimer = setTimeout(() => {
      if (connection.state === 'connecting') {
        debug('Connection timeout for %s', connectionId);
        this._handleConnectionError(connectionId, new Error('Connection timeout'));
      }
    }, this._config.connectionTimeout) as any;

    // Set up event handlers
    this._setupConnectionHandlers(connection);

    return websocket;
  }

  /**
   * Close a specific connection
   */
  public async closeConnection(connectionId: string): Promise<void> {
    const connection = this._connections.get(connectionId);
    if (!connection) {
      debug('Connection not found for close: %s', connectionId);
      return;
    }

    debug('Closing connection: %s', connectionId);
    connection.state = 'disconnecting';

    // Clean up timers
    this._cleanupConnectionTimers(connection);

    // Close WebSocket
    try {
      if (connection.websocket.readyState === WebSocket.OPEN) {
        connection.websocket.close(1000, 'Connection closed by manager');
      }
    } catch (error) {
      debug('Error closing WebSocket for %s: %o', connectionId, error);
    }

    // Remove from tracking
    this._removeConnection(connectionId);
  }

  /**
   * Close all connections to a specific URL
   */
  public async closeConnectionsToUrl(url: string): Promise<void> {
    const connectionIds = this._connectionsByUrl.get(url);
    if (!connectionIds) {
      debug('No connections found for URL: %s', url);
      return;
    }

    debug('Closing %d connections to URL: %s', connectionIds.size, url);
    const closePromises = Array.from(connectionIds).map(id => this.closeConnection(id));
    await Promise.all(closePromises);
  }

  /**
   * Get connection statistics
   */
  public getConnectionStats() {
    const connections = Array.from(this._connections.values());
    const byState = connections.reduce((acc, conn) => {
      acc[conn.state] = (acc[conn.state] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return {
      total: connections.length,
      byState,
      byUrl: Object.fromEntries(
        Array.from(this._connectionsByUrl.entries()).map(([url, ids]) => [url, ids.size])
      ),
      activeConnections: connections.filter(c => c.state === 'connected').length,
      maxConnections: this._config.maxConnections
    };
  }

  /**
   * Shutdown the connection manager
   */
  public async shutdown(): Promise<void> {
    if (this._isShuttingDown) {
      return;
    }

    debug('Shutting down ConnectionManager');
    this._isShuttingDown = true;

    // Close all connections
    const closePromises = Array.from(this._connections.keys()).map(id => this.closeConnection(id));
    await Promise.all(closePromises);

    // Clear all tracking
    this._connections.clear();
    this._connectionsByUrl.clear();

    debug('ConnectionManager shutdown complete');
  }

  private _setupConnectionHandlers(connection: ManagedConnection): void {
    const { websocket, id } = connection;

    websocket.addEventListener('open', () => {
      debug('Connection opened: %s', id);
      connection.state = 'connected';
      connection.connectedAt = new Date();
      connection.lastActivity = new Date();

      // Clear connection timeout
      if (connection.connectionTimer) {
        clearTimeout(connection.connectionTimer);
        connection.connectionTimer = undefined;
      }

      // Start keep-alive
      this._startKeepAlive(connection);
    });

    websocket.addEventListener('close', (event) => {
      debug('Connection closed: %s (code: %d, reason: %s)', id, event.code, event.reason);
      connection.state = 'disconnected';
      this._cleanupConnectionTimers(connection);
      this._removeConnection(id);
    });

    websocket.addEventListener('error', (event) => {
      debug('Connection error: %s', id, event);
      this._handleConnectionError(id, new Error('WebSocket error'));
    });

    websocket.addEventListener('message', () => {
      connection.lastActivity = new Date();
    });

    // Override send to track activity
    const originalSend = websocket.send;
    websocket.send = function(data: any) {
      connection.lastActivity = new Date();
      return originalSend.call(this, data);
    };
  }

  private _startKeepAlive(connection: ManagedConnection): void {
    if (connection.keepAliveTimer) {
      clearInterval(connection.keepAliveTimer);
    }

    // DISABLED: Custom keepalive interferes with one.core's built-in protocol
    // The one.core/one.models system handles its own keepalive mechanism
    // Our custom ping messages were causing "No lifeSign" errors in one.leute
    
    console.log('[ConnectionManager] Keepalive disabled - relying on one.core built-in protocol');
    
    // Don't start any custom keepalive timer
    // connection.keepAliveTimer = setInterval(() => {
    //   if (connection.state !== 'connected') {
    //     return;
    //   }
    //
    //   try {
    //     // Send ping if WebSocket supports it
    //     if (connection.websocket.readyState === WebSocket.OPEN) {
    //       // Use a simple ping message to avoid any complex serialization issues
    //       const pingMessage = '{"command":"ping"}';
    //       connection.websocket.send(pingMessage);
    //     }
    //   } catch (error) {
    //     debug('Keep-alive ping failed for %s: %o', connection.id, error);
    //     
    //     // Clear the keep-alive timer to prevent further pings
    //     if (connection.keepAliveTimer) {
    //       clearInterval(connection.keepAliveTimer);
    //       connection.keepAliveTimer = undefined;
    //     }
    //     
    //     // Only handle the error if the connection is still in a valid state
    //     if (connection.state === 'connected') {
    //       this._handleConnectionError(connection.id, error as Error);
    //     }
    //   }
    // }, this._config.keepAliveInterval) as any;
  }

  private _handleConnectionError(connectionId: string, error: Error): void {
    const connection = this._connections.get(connectionId);
    if (!connection) {
      return;
    }

    debug('Handling connection error for %s: %o', connectionId, error);
    
    // Prevent infinite retry loops by checking if we're already in error state
    if (connection.state === 'error') {
      debug('Connection %s already in error state, skipping retry logic', connectionId);
      return;
    }
    
    connection.state = 'error';
    this._cleanupConnectionTimers(connection);

    // Attempt retry if within limits
    if (connection.retryCount < this._config.retryAttempts) {
      connection.retryCount++;
      debug('Scheduling retry %d/%d for %s', connection.retryCount, this._config.retryAttempts, connectionId);
      
      setTimeout(() => {
        this._retryConnection(connectionId);
      }, this._config.retryDelay * connection.retryCount);
    } else {
      debug('Max retries exceeded for %s, removing connection', connectionId);
      this._removeConnection(connectionId);
    }
  }

  private async _retryConnection(connectionId: string): Promise<void> {
    const connection = this._connections.get(connectionId);
    if (!connection || this._isShuttingDown) {
      return;
    }

    debug('Retrying connection: %s', connectionId);
    
    try {
      // Close old WebSocket
      if (connection.websocket.readyState !== WebSocket.CLOSED) {
        connection.websocket.close();
      }

      // Create new WebSocket
      const newWebSocket = new OriginalWebSocket(connection.url);
      connection.websocket = newWebSocket;
      connection.state = 'connecting';
      
      // Set up handlers for new WebSocket
      this._setupConnectionHandlers(connection);

    } catch (error) {
      debug('Retry failed for %s: %o', connectionId, error);
      
      // Instead of calling _handleConnectionError (which could cause infinite loop),
      // directly remove the connection if retry fails
      debug('Removing connection %s due to retry failure', connectionId);
      this._removeConnection(connectionId);
    }
  }

  private _cleanupConnectionTimers(connection: ManagedConnection): void {
    if (connection.keepAliveTimer) {
      clearInterval(connection.keepAliveTimer);
      connection.keepAliveTimer = undefined;
    }

    if (connection.connectionTimer) {
      clearTimeout(connection.connectionTimer);
      connection.connectionTimer = undefined;
    }
  }

  private _removeConnection(connectionId: string): void {
    const connection = this._connections.get(connectionId);
    if (!connection) {
      return;
    }

    debug('Removing connection: %s', connectionId);

    // Clean up timers
    this._cleanupConnectionTimers(connection);

    // Remove from URL tracking
    const urlConnections = this._connectionsByUrl.get(connection.url);
    if (urlConnections) {
      urlConnections.delete(connectionId);
      if (urlConnections.size === 0) {
        this._connectionsByUrl.delete(connection.url);
      }
    }

    // Remove from main tracking
    this._connections.delete(connectionId);
  }
}

// Global instance
let globalConnectionManager: ConnectionManager | null = null;

/**
 * Get the global connection manager instance
 */
export function getConnectionManager(config?: Partial<ConnectionConfig>): ConnectionManager {
  if (!globalConnectionManager) {
    globalConnectionManager = ConnectionManager.getInstance(config);
  }
  return globalConnectionManager;
}

/**
 * Enhanced WebSocket that uses the connection manager
 */
export class ManagedWebSocket extends OriginalWebSocket {
  private _connectionId: string | null = null;

  constructor(url: string, protocols?: string | string[]) {
    // Create a placeholder - we'll replace this with the managed connection
    super('data:,'); // Use data URL as placeholder
    
    // Get managed connection
    const manager = getConnectionManager();
    manager.createConnection(url, protocols).then(managedWS => {
      // Replace the placeholder with the managed WebSocket
      Object.setPrototypeOf(this, Object.getPrototypeOf(managedWS));
      Object.assign(this, managedWS);
    }).catch(error => {
      // Emit error event
      this.dispatchEvent(new ErrorEvent('error', { error }));
    });
  }
}

/**
 * Replace global WebSocket with managed version
 */
export function enableManagedConnections(config?: Partial<ConnectionConfig>): void {
  // Initialize connection manager
  getConnectionManager(config);
  
  // Replace global WebSocket
  (global as any).WebSocket = ManagedWebSocket;
  
  debug('Managed connections enabled');
}

/**
 * Disable managed connections and restore original WebSocket
 */
export function disableManagedConnections(): void {
  if (globalConnectionManager) {
    globalConnectionManager.shutdown();
    globalConnectionManager = null;
  }
  
  // Note: We can't easily restore the original WebSocket here
  // This should be called during app shutdown
  debug('Managed connections disabled');
} 