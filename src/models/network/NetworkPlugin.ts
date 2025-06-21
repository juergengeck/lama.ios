/**
 * NetworkPlugin - WebSocket Connection to CommServer using one.models Connection architecture
 * 
 * This plugin establishes and manages the WebSocket connection to the CommServer using
 * one.models Connection objects with proper plugin architecture.
 * It handles the connection lifecycle, authentication, and message forwarding.
 * 
 * Flow:
 * 1. Connect to wss://comm10.dev.refinio.one using one.models Connection
 * 2. Send 'register' command with our public key
 * 3. Handle authentication flow
 * 4. Forward all messages to AppModel.handleCommServerMessage()
 * 5. Support EncryptionPlugin integration for peer-to-peer communication
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { createWebSocket } from '@refinio/one.core/lib/system/websocket.js';
import { NetworkPluginAdapter } from './NetworkPluginAdapter';

// Dynamic imports for one.models classes
let Connection: any;
let PromisePlugin: any;
let FragmentationPlugin: any;
let EncryptionPlugin: any;
let KeepAlivePlugin: any;

// Constants for plugin configuration (matching EncryptedConnectionHandshake.js)
const FRAGMENTATION_CHUNKSIZE = 65536;
const KEEPALIVE_TIMER = 20000;        // 20 seconds
const KEEPALIVE_TIMEOUT = 60000;      // 60 seconds - increased from 25s to prevent premature timeouts

export interface NetworkPluginConfig {
  commServerUrl: string;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
}

export interface ConnectionState {
  status: 'disconnected' | 'connecting' | 'connected' | 'authenticating' | 'authenticated' | 'error';
  lastConnected?: Date;
  lastError?: Error;
  reconnectAttempts: number;
}

export class NetworkPlugin {
  // Static counter for consistent connection IDs
  private static connectionCounter: number = 0;

  // Events
  public readonly onConnected = new OEvent<(connectionId: string) => void>();
  public readonly onDisconnected = new OEvent<(reason: string) => void>();
  public readonly onAuthenticated = new OEvent<(connectionId: string) => void>();
  public readonly onMessageReceived = new OEvent<(connectionId: string, message: any) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // State
  public config: NetworkPluginConfig;
  private connection?: any;  // Changed from Connection to any temporarily
  private connectionId: string = '';
  private connectionState: ConnectionState;
  private myPublicKey?: string;
  private myPersonId?: SHA256IdHash<Person>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private messageHandler?: (connectionId: string, message: any, commServerUrl?: string) => Promise<any>;
  private commServerManager?: any; // Assuming a commServerManager is available
  private isConnected: boolean = false;

  constructor(config: NetworkPluginConfig) {
    this.config = {
      reconnectInterval: 5000,
      maxReconnectAttempts: 10,
      ...config
    };

    this.connectionState = {
      status: 'disconnected',
      reconnectAttempts: 0
    };

    // Static counter to ensure unique connection IDs for debugging
    if (typeof NetworkPlugin.connectionCounter === 'undefined') {
      NetworkPlugin.connectionCounter = 0;
    }
    NetworkPlugin.connectionCounter += 1;
    
    console.log(`[NetworkPlugin] 🚀 NetworkPlugin constructor called - ID: conn-${NetworkPlugin.connectionCounter}`);
    console.log('[NetworkPlugin] Initialized with config:', {
      url: this.config.commServerUrl,
      reconnectInterval: this.config.reconnectInterval,
      maxReconnectAttempts: this.config.maxReconnectAttempts
    });
  }

  /**
   * Load one.models classes using require() for better compatibility
   */
  private async loadOneModelsClasses(): Promise<void> {
    if (!Connection) {
      try {
        // Use require() for better module resolution
        const ConnectionModule = require('@refinio/one.models/lib/misc/Connection/Connection.js');
        Connection = ConnectionModule.default || ConnectionModule;
        
        const PromisePluginModule = require('@refinio/one.models/lib/misc/Connection/plugins/PromisePlugin.js');
        PromisePlugin = PromisePluginModule.default || PromisePluginModule;
        
        const FragmentationPluginModule = require('@refinio/one.models/lib/misc/Connection/plugins/FragmentationPlugin.js');
        // FragmentationPlugin is a named export, not default
        FragmentationPlugin = FragmentationPluginModule.FragmentationPlugin || FragmentationPluginModule.default || FragmentationPluginModule;
        
        const EncryptionPluginModule = require('@refinio/one.models/lib/misc/Connection/plugins/EncryptionPlugin.js');
        // EncryptionPlugin is a named export, not default
        EncryptionPlugin = EncryptionPluginModule.EncryptionPlugin || EncryptionPluginModule.default || EncryptionPluginModule;
        
        const KeepAlivePluginModule = require('@refinio/one.models/lib/misc/Connection/plugins/KeepAlivePlugin.js');
        // KeepAlivePlugin is a named export, not default
        KeepAlivePlugin = KeepAlivePluginModule.KeepAlivePlugin || KeepAlivePluginModule.default || KeepAlivePluginModule;
        
        console.log('[NetworkPlugin] ✅ One.models classes loaded successfully');
        console.log('[NetworkPlugin] 🔍 Loaded classes:', {
          Connection: !!Connection,
          PromisePlugin: !!PromisePlugin,
          FragmentationPlugin: !!FragmentationPlugin,
          EncryptionPlugin: !!EncryptionPlugin,
          KeepAlivePlugin: !!KeepAlivePlugin
        });
        console.log('[NetworkPlugin] 🔍 Plugin types:', {
          PromisePlugin: typeof PromisePlugin,
          FragmentationPlugin: typeof FragmentationPlugin,
          EncryptionPlugin: typeof EncryptionPlugin,
          KeepAlivePlugin: typeof KeepAlivePlugin
        });
      } catch (error) {
        console.error('[NetworkPlugin] ❌ Failed to load one.models classes:', error);
        throw new Error(`Failed to load one.models classes: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /**
   * Set our identity for CommServer registration
   */
  public setIdentity(publicKey: string, personId?: SHA256IdHash<Person>): void {
    this.myPublicKey = publicKey;
    this.myPersonId = personId;
    console.log('[NetworkPlugin] Identity set:', publicKey.slice(0, 16) + '...');
    
    // Try to connect if both requirements are met
    this.tryConnect();
  }

  /**
   * Set message handler (called by AppModel)
   */
  public setMessageHandler(handler: (connectionId: string, message: any, commServerUrl?: string) => Promise<any>): void {
    this.messageHandler = handler;
    console.log('[NetworkPlugin] Message handler set');
  }

  /**
   * Set CommServerManager reference (called by AppModel)
   */
  public setCommServerManager(commServerManager: any): void {
    this.commServerManager = commServerManager;
    console.log('[NetworkPlugin] CommServerManager set');
    
    // If we have a pending connection, adopt it now
    console.log('[NetworkPlugin] 🔍 setCommServerManager() calling adoptConnectionWhenReady()');
    this.adoptConnectionWhenReady();
    
    // Try to connect if both requirements are met
    this.tryConnect();
  }

  /**
   * Try to connect only if both identity and CommServerManager are available
   */
  private tryConnect(): void {
    if (this.myPublicKey && this.commServerManager && this.connectionState.status === 'disconnected') {
      console.log('[NetworkPlugin] 🚀 Both identity and CommServerManager available - initiating connection');
      this.connect().catch(error => {
        console.error('[NetworkPlugin] ❌ Failed to connect:', error);
      });
    } else {
      console.log('[NetworkPlugin] ✅ Identity ready - waiting for CommServerManager or already connected');
      console.log('[NetworkPlugin] 🔍   - Has identity:', !!this.myPublicKey);
      console.log('[NetworkPlugin] 🔍   - Has CommServerManager:', !!this.commServerManager);
      console.log('[NetworkPlugin] 🔍   - Current status:', this.connectionState.status);
    }
  }

  /**
   * Adopt connection when CommServerManager becomes available
   */
  private adoptConnectionWhenReady(): void {
    console.log('[NetworkPlugin] 🔍 adoptConnectionWhenReady() called');
    console.log('[NetworkPlugin] 🔍   - commServerManager available:', !!this.commServerManager);
    console.log('[NetworkPlugin] 🔍   - connection available:', !!this.connection);
    console.log('[NetworkPlugin] 🔍   - connectionId available:', !!this.connectionId);
    console.log('[NetworkPlugin] 🔍   - isConnected:', this.isConnected);
    
    if (this.commServerManager && this.connection && this.connectionId && this.isConnected) {
      console.log(`[NetworkPlugin] 🚀 Adopting connection ${this.connectionId} with CommServerManager`);
      this.commServerManager.adoptConnection(this.connectionId, this.connection, this.config.commServerUrl);
    } else {
      console.log('[NetworkPlugin] ⚠️ Cannot adopt connection - missing requirements');
    }
  }

  /**
   * Connect to CommServer using one.models Connection pattern
   * Following EncryptedConnectionHandshake.js reference implementation
   */
  public async connect(): Promise<void> {
    if (this.connectionState.status === 'connecting' || this.connectionState.status === 'connected') {
      console.log('[NetworkPlugin] Already connecting or connected');
      return;
    }

    if (!this.myPublicKey) {
      throw new Error('Identity must be set before connecting');
    }

    console.log('[NetworkPlugin] 🔗 Establishing connection using one.models pattern:', this.config.commServerUrl);
    this.connectionState.status = 'connecting';

    try {
      // Phase 1: Pre-connection diagnostics and setup
      console.log('[NetworkPlugin] 📋 Phase 1: Pre-connection setup');
      console.log('[NetworkPlugin] 🔍   - Target URL:', this.config.commServerUrl);
      console.log('[NetworkPlugin] 🔍   - Public key available:', !!this.myPublicKey);
      
      // Load one.models classes
      await this.loadOneModelsClasses();
      console.log('[NetworkPlugin] ✅   - One.models classes loaded');

      // Phase 2: Create Connection with timeout (following one.models pattern)
      console.log('[NetworkPlugin] 📋 Phase 2: Creating Connection object');
      const webSocket = createWebSocket(this.config.commServerUrl);
      console.log('[NetworkPlugin] 🔍   - WebSocket created for:', this.config.commServerUrl);
      
      // Create Connection with 5 second timeout (as per EncryptedConnectionHandshake.js)
      this.connection = new Connection(webSocket, 5000);
      this.connectionId = `conn-${NetworkPlugin.connectionCounter}`;
      
      console.log(`[NetworkPlugin] 🔌 Attached to connection ${this.connectionId} (internal id: ${NetworkPlugin.connectionCounter})`);
      
      // Phase 3: Add plugins in CORRECT ORDER (following one.models reference)
      console.log('[NetworkPlugin] 📋 Phase 3: Adding plugins in correct order');
      
      // 1. Add PromisePlugin FIRST (as per EncryptedConnectionHandshake.js)
      this.connection.addPlugin(new PromisePlugin());
      console.log('[NetworkPlugin] ✅   - PromisePlugin added (first)');
      
      // Phase 4: Wait for connection to open (following one.models pattern)
      console.log('[NetworkPlugin] 📋 Phase 4: Waiting for connection to open');
      await this.connection.waitForOpen();
      console.log('[NetworkPlugin] ✅   - Connection opened successfully');

      // Phase 5: Add remaining plugins in correct order AFTER connection is open
      console.log('[NetworkPlugin] 📋 Phase 5: Adding remaining plugins');
      
      // 2. Add KeepAlivePlugin before promise (as per one.models reference)
      console.log('[NetworkPlugin] 🔍 Phase 5.1: About to create KeepAlivePlugin');
      console.log('[NetworkPlugin] 🔍   - KeepAlivePlugin class available:', !!KeepAlivePlugin);
      console.log('[NetworkPlugin] 🔍   - KeepAlivePlugin is function:', typeof KeepAlivePlugin === 'function');
      const keepAlivePlugin = new KeepAlivePlugin(KEEPALIVE_TIMER, KEEPALIVE_TIMEOUT);
      console.log('[NetworkPlugin] 🔍   - KeepAlivePlugin instance created:', !!keepAlivePlugin);
      this.connection.addPlugin(keepAlivePlugin, { before: 'promise' });
      console.log('[NetworkPlugin] ✅   - KeepAlivePlugin added (before promise)');
      
      // 3. Add FragmentationPlugin before promise (as per one.models reference)
      console.log('[NetworkPlugin] 🔍 Phase 5.2: About to create FragmentationPlugin');
      console.log('[NetworkPlugin] 🔍   - FragmentationPlugin class available:', !!FragmentationPlugin);
      console.log('[NetworkPlugin] 🔍   - FragmentationPlugin is function:', typeof FragmentationPlugin === 'function');
      const fragmentationPlugin = new FragmentationPlugin(FRAGMENTATION_CHUNKSIZE);
      console.log('[NetworkPlugin] 🔍   - FragmentationPlugin instance created:', !!fragmentationPlugin);
      this.connection.addPlugin(fragmentationPlugin, { before: 'promise' });
      console.log('[NetworkPlugin] ✅   - FragmentationPlugin added (before promise)');
      
      // 4. Add NetworkPluginAdapter LAST to bridge between one.models.Connection and our NetworkPlugin
      console.log('[NetworkPlugin] 🔍 Phase 5.3: About to create NetworkPluginAdapter');
      console.log('[NetworkPlugin] 🔍   - NetworkPluginAdapter class available:', !!NetworkPluginAdapter);
      console.log('[NetworkPlugin] 🔍   - NetworkPluginAdapter is function:', typeof NetworkPluginAdapter === 'function');
      const networkPluginAdapter = new NetworkPluginAdapter(this);
      console.log('[NetworkPlugin] 🔍   - NetworkPluginAdapter instance created:', !!networkPluginAdapter);
      this.connection.addPlugin(networkPluginAdapter);
      console.log('[NetworkPlugin] ✅   - NetworkPluginAdapter added (last)');
      
      // Validate plugin ordering
      this.validatePluginOrdering();

      // Phase 6: Plugin events configured automatically by one.models
      console.log('[NetworkPlugin] 📋 Phase 6: Plugin events configured automatically');

      // Phase 7: Connection established - update state
      console.log('[NetworkPlugin] 📋 Phase 7: Finalizing connection');
      this.connectionState.status = 'connected';
      this.connectionState.lastConnected = new Date();
      this.connectionState.reconnectAttempts = 0;
      console.log('[NetworkPlugin] ✅   - Connection state updated');

      // Emit connected event
      this.onConnected.emit(this.connectionId);
      console.log('[NetworkPlugin] 🎉 Connection establishment complete!');
      
    } catch (error) {
      console.error('[NetworkPlugin] ❌ Connection establishment failed:', error);
      
      // Clean up connection on failure (following one.models pattern)
      if (this.connection) {
        try {
          this.connection.close(error instanceof Error ? error.toString() : 'Connection failed');
          console.log('[NetworkPlugin] 🧹 Connection closed due to error');
        } catch (closeError) {
          console.error('[NetworkPlugin] ❌ Error closing connection:', closeError);
        }
        this.connection = undefined;
      }
      
      // Update state and emit error
      this.connectionState.status = 'error';
      this.connectionState.lastError = error as Error;
      this.connectionId = '';
      this.onError.emit(error as Error);
      
      // Schedule reconnect attempt
      this.scheduleReconnect();
      throw error;
    }
  }

  /**
   * This method is called by the NetworkPluginAdapter when the underlying
   * one.models.Connection fires the 'opened' event.
   */
  public onConnectionOpened(): void {
    console.log(`[NetworkPlugin] 🟢 Connection ${this.connectionId} opened via adapter.`);
    this.isConnected = true;
    
    // Try to adopt connection - will work if CommServerManager is already set
    console.log('[NetworkPlugin] 🔍 About to call adoptConnectionWhenReady() from onConnectionOpened');
    this.adoptConnectionWhenReady();
  }

  /**
   * Handles the connection closing, called by NetworkPluginAdapter.
   */
  public onConnectionClosed(event?: CloseEvent): void {
    console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed via adapter:`, event?.reason || 'Unknown reason');
    this.isConnected = false;
    this.handleConnectionClose(this.connectionId);
  }

  /**
   * Handles connection errors, called by NetworkPluginAdapter.
   */
  public onConnectionError(error: Error | Event): void {
    console.error(`[NetworkPlugin] ❌ Connection ${this.connectionId} error via adapter:`, error);
    const event = error instanceof Error ? new Event('error') : error;
    this.handleConnectionError(this.connectionId, error as Error);
  }

  /**
   * one.models.Connection fires the 'message' event.
   */
  public onMessage(data: string | ArrayBuffer | Uint8Array): void {
    if (this.commServerManager) {
      let message;
      try {
        // Most messages are JSON strings
        message = JSON.parse(data as string);
      } catch (e) {
        // If not JSON, it might be a binary message for P2P
        message = data;
      }
      this.commServerManager.handleMessage(this.connectionId, message);
    }
  }

  /**
   * Add EncryptionPlugin to existing connection for peer-to-peer communication
   */
  public async addEncryptionPlugin(sharedKey: Uint8Array, evenLocalNonceCounter: boolean): Promise<void> {
    if (!this.connection) {
      throw new Error('No connection available for EncryptionPlugin');
    }

    console.log('[NetworkPlugin] 🔐 Adding EncryptionPlugin with shared key');
    console.log('[NetworkPlugin] 🔐   - Shared key length:', sharedKey.length);
    console.log('[NetworkPlugin] 🔐   - Even local nonce counter:', evenLocalNonceCounter);

    try {
      // Add EncryptionPlugin before other plugins (following one.models pattern)
      const encryptionPlugin = new EncryptionPlugin(sharedKey, evenLocalNonceCounter);
      this.connection.addPlugin(encryptionPlugin, { before: 'keepalive' });
      
      console.log('[NetworkPlugin] ✅ EncryptionPlugin added successfully');
      
      // Re-validate plugin ordering after adding EncryptionPlugin
      this.validatePluginOrdering();
      
    } catch (error) {
      console.error('[NetworkPlugin] ❌ Failed to add EncryptionPlugin:', error);
      throw error;
    }
  }

  /**
   * Disconnect from CommServer
   */
  public async disconnect(): Promise<void> {
    console.log('[NetworkPlugin] Disconnecting...');
    
    // Clear reconnect timer
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    
    // Close Connection
    if (this.connection) {
      try {
        this.connection.close('Disconnect requested');
        console.log('[NetworkPlugin] Connection closed');
      } catch (error) {
        console.error('[NetworkPlugin] Error closing connection:', error);
      }
      this.connection = undefined;
    }
    
    // Update state
    this.connectionState.status = 'disconnected';
    this.connectionId = '';
    
    console.log('[NetworkPlugin] Disconnected');
  }

  /**
   * Connect to CommServer (legacy method for compatibility)
   */
  public async connectToCommServer(commServerUrl: string): Promise<string> {
    console.log('[NetworkPlugin] Legacy connectToCommServer called, delegating to connect()');
    
    // Update config with new URL if different
    if (this.config.commServerUrl !== commServerUrl) {
      this.config.commServerUrl = commServerUrl;
    }
    
    await this.connect();
    
    if (!this.connectionId) {
      throw new Error('Connection established but no connection ID available');
    }
    
    return this.connectionId;
  }

  /**
   * Sends a message through the appropriate protocol handler.
   * This is now simplified as the manager/protocol handler deals with the payload.
   */
  public sendMessage(message: any): void {
    if (this.connection?.isOpen) {
      this.connection.send(JSON.stringify(message));
    }
  }

  /**
   * Send binary message to peer connection
   */
  public async sendBinaryMessage(connectionId: string, data: Uint8Array): Promise<void> {
    if (!this.connection) {
      throw new Error('No connection available');
    }

    console.log(`[NetworkPlugin] 📦 Sending binary message to ${connectionId}:`, data.length, 'bytes');
    
    try {
      // Use Connection's send method for binary data
      this.connection.send(data);
      console.log('[NetworkPlugin] ✅ Binary message sent successfully');
    } catch (error) {
      console.error('[NetworkPlugin] ❌ Failed to send binary message:', error);
      throw error;
    }
  }

  /**
   * Internal method to send messages via Connection
   */
  private async sendMessageInternal(message: any): Promise<void> {
    if (!this.connection) {
      throw new Error('Connection not available');
    }

    // Check connection state
    if (this.connection.readyState !== WebSocket.OPEN) {
      throw new Error(`Connection not open (state: ${this.getReadyStateString(this.connection.readyState)})`);
    }

    console.log('[NetworkPlugin] 🔍 SEND MESSAGE DEBUG:');
    console.log('[NetworkPlugin] 🔍   - Message command:', message.command);
    console.log('[NetworkPlugin] 🔍   - Message keys:', Object.keys(message));
    console.log('[NetworkPlugin] 🔍   - Connection state:', this.getReadyStateString(this.connection.readyState));
    console.log('[NetworkPlugin] 🔍   - JSON length:', JSON.stringify(message).length);
    console.log('[NetworkPlugin] 🔍   - JSON preview:', JSON.stringify(message));

    try {
      // Send JSON message via Connection
      console.log(`[NetworkPlugin] 📤 SEND JSON [${this.connectionId}] #${NetworkPlugin.connectionCounter}: ${JSON.stringify(message)}`);
      this.connection.send(JSON.stringify(message));
      console.log('[NetworkPlugin] ✅ Message sent successfully');
    } catch (error) {
      console.error('[NetworkPlugin] ❌ Failed to send message:', error);
      throw error;
    }
  }

  /**
   * Get connection state
   */
  public getConnectionState(): ConnectionState {
    return { ...this.connectionState };
  }

  /**
   * Handle connection error event
   */
  private handleConnectionError(connectionId: string, error: Error): void {
    console.error(`[NetworkPlugin] ❌ Connection Error ${connectionId}:`, error);
    // Here you would typically emit an error event for the UI
  }

  /**
   * Handle connection close event
   */
  private handleConnectionClose(connectionId: string): void {
    console.log(`[NetworkPlugin] 🔴 Connection ${connectionId} closed.`);
    // Here you would handle cleanup and potential reconnection logic
  }

  /**
   * Schedule reconnection attempt
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }

    if (this.connectionState.reconnectAttempts >= (this.config.maxReconnectAttempts || 10)) {
      console.error('[NetworkPlugin] Max reconnection attempts reached');
      return;
    }

    this.connectionState.reconnectAttempts++;
    const delay = this.config.reconnectInterval || 5000;
    
    console.log(`[NetworkPlugin] Scheduling reconnect attempt ${this.connectionState.reconnectAttempts} in ${delay}ms`);
    
    this.reconnectTimer = setTimeout(() => {
      console.log('[NetworkPlugin] Attempting reconnection...');
      this.connect().catch(error => {
        console.error('[NetworkPlugin] Reconnection failed:', error);
      });
    }, delay);
  }

  /**
   * Get connection statistics
   */
  public getStats(): {
    status: string;
    connectionId?: string;
    lastConnected?: Date;
    reconnectAttempts: number;
    hasPublicKey: boolean;
  } {
    return {
      status: this.connectionState.status,
      connectionId: this.connectionId,
      lastConnected: this.connectionState.lastConnected,
      reconnectAttempts: this.connectionState.reconnectAttempts,
      hasPublicKey: !!this.myPublicKey
    };
  }

  /**
   * Get human-readable Connection ready state
   */
  private getReadyStateString(readyState?: number): string {
    if (readyState === undefined) return 'UNDEFINED';
    switch (readyState) {
      case WebSocket.CONNECTING: return 'CONNECTING (0)';
      case WebSocket.OPEN: return 'OPEN (1)';
      case WebSocket.CLOSING: return 'CLOSING (2)';
      case WebSocket.CLOSED: return 'CLOSED (3)';
      default: return `UNKNOWN (${readyState})`;
    }
  }

  /**
   * Send communication_request to establish peer connection
   * This is the actual CommServer protocol message for connecting to a peer
   */
  public async sendCommunicationRequest(sourcePublicKey: string, targetPublicKey: string): Promise<void> {
    if (!this.connection || this.connection.readyState !== WebSocket.OPEN) {
      throw new Error('Connection not connected');
    }

    const communicationRequest = {
      command: 'communication_request',
      sourcePublicKey: sourcePublicKey,
      targetPublicKey: targetPublicKey
    };

    console.log('[NetworkPlugin] Sending communication_request:');
    console.log('[NetworkPlugin]   - Source:', sourcePublicKey.slice(0, 16) + '...');
    console.log('[NetworkPlugin]   - Target:', targetPublicKey.slice(0, 16) + '...');
    
    try {
      await this.sendMessageInternal(communicationRequest);
      console.log('[NetworkPlugin] ✅ Communication request sent');
    } catch (error) {
      console.error('[NetworkPlugin] Failed to send communication request:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  /**
   * Validate plugin ordering and log plugin chain for debugging
   * Ensures plugins are in the correct order according to one.models patterns
   */
  private validatePluginOrdering(): void {
    if (!this.connection || !this.connection.plugins) {
      console.warn('[NetworkPlugin] ⚠️ Cannot validate plugin ordering - no connection or plugins available');
      return;
    }

    console.log('[NetworkPlugin] 🔍 Validating plugin ordering...');
    console.log('[NetworkPlugin] 🔍   - Total plugins:', this.connection.plugins.length);
    
    // Log current plugin order
    const pluginNames = this.connection.plugins.map((plugin: any, index: number) => {
      const pluginName = plugin.constructor?.name || 'UnknownPlugin';
      console.log(`[NetworkPlugin] 🔍   - Plugin ${index + 1}: ${pluginName}`);
      return pluginName;
    });
    
    // Expected plugin order patterns:
    // Standard connection: [KeepAlivePlugin, FragmentationPlugin, PromisePlugin]
    // Encrypted connection: [EncryptionPlugin, KeepAlivePlugin, FragmentationPlugin, PromisePlugin]
    
    // Check for PromisePlugin presence (should always be present)
    const hasPromisePlugin = pluginNames.includes('PromisePlugin');
    if (!hasPromisePlugin) {
      console.error('[NetworkPlugin] ❌ Plugin validation failed: PromisePlugin not found');
      return;
    }
    
    // Check plugin positioning relative to PromisePlugin
    const promisePluginIndex = pluginNames.indexOf('PromisePlugin');
    console.log('[NetworkPlugin] 🔍   - PromisePlugin position:', promisePluginIndex + 1);
    
    // Validate that other plugins are positioned before PromisePlugin (lower index)
    const pluginsBeforePromise = pluginNames.slice(0, promisePluginIndex);
    const pluginsAfterPromise = pluginNames.slice(promisePluginIndex + 1);
    
    console.log('[NetworkPlugin] 🔍   - Plugins before PromisePlugin:', pluginsBeforePromise.join(', ') || 'none');
    console.log('[NetworkPlugin] 🔍   - Plugins after PromisePlugin:', pluginsAfterPromise.join(', ') || 'none');
    
    // Check for expected plugins in correct positions
    const expectedBeforePromise = ['EncryptionPlugin', 'KeepAlivePlugin', 'FragmentationPlugin'];
    const unexpectedAfterPromise = pluginsAfterPromise.filter(name => expectedBeforePromise.includes(name));
    
    if (unexpectedAfterPromise.length > 0) {
      console.warn('[NetworkPlugin] ⚠️ Plugin ordering warning: Found plugins after PromisePlugin that should be before:', unexpectedAfterPromise.join(', '));
    }
    
    // Validate EncryptionPlugin positioning (if present)
    if (pluginNames.includes('EncryptionPlugin')) {
      const encryptionPluginIndex = pluginNames.indexOf('EncryptionPlugin');
      if (encryptionPluginIndex > promisePluginIndex) {
        console.error('[NetworkPlugin] ❌ Plugin validation failed: EncryptionPlugin found after PromisePlugin');
      } else {
        console.log('[NetworkPlugin] ✅   - EncryptionPlugin correctly positioned before PromisePlugin');
      }
    }
    
    // Log final validation result
    const isValidOrdering = unexpectedAfterPromise.length === 0;
    if (isValidOrdering) {
      console.log('[NetworkPlugin] ✅ Plugin ordering validation passed');
    } else {
      console.warn('[NetworkPlugin] ⚠️ Plugin ordering validation completed with warnings');
    }
    
    // Log plugin chain summary
    console.log('[NetworkPlugin] 📋 Plugin chain summary:', pluginNames.join(' → '));
  }

  public getMyPublicKey(): string | undefined {
    return this.myPublicKey;
  }
} 