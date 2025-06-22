/**
 * NetworkPlugin - Raw WebSocket connection to CommServer
 * 
 * This plugin provides:
 * 1. Raw WebSocket connection to CommServer (no one.models plugins)
 * 2. Message routing to CommServerManager  
 * 3. Connection state management and reconnection logic
 * 4. Plain text and JSON message handling for CommServer protocol
 * 
 * Architecture: Uses raw WebSocket to match CommServer's simple text-based protocol.
 * CommServer doesn't understand one.models fragmentation or other plugins.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { createWebSocket } from '@refinio/one.core/lib/system/websocket.js';
import { WebSocket } from 'ws';
import type { CommServerManager } from './CommServerManager.js';

// Raw WebSocket connection - no one.models plugins needed for CommServer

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
  private connection: WebSocket | null = null;
  private connectionId: string = '';
  private connectionState: ConnectionState;
  private myPublicKey?: string;
  private myPersonId?: SHA256IdHash<Person>;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private messageHandler?: (connectionId: string, message: any, commServerUrl?: string) => Promise<any>;
  private commServerManager: CommServerManager | null = null;
  private isConnected: boolean = false;
  private connectionAdopted: boolean = false;
  
  // Encryption support
  private encryptionEnabled: boolean = false;
  private symmetricKey: Uint8Array | null = null;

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
    console.log('[NetworkPlugin] 🔍   - connectionAdopted:', this.connectionAdopted);
    
    if (!this.commServerManager || !this.connection || !this.connectionId || !this.isConnected) {
      console.log('[NetworkPlugin] ⚠️ Cannot adopt connection - missing requirements');
      return;
    }

    if (this.connectionAdopted) {
      console.log('[NetworkPlugin] ⚠️ Connection already adopted, skipping');
      return;
    }

    console.log(`[NetworkPlugin] 🚀 Adopting connection ${this.connectionId} with CommServerManager`);
    this.commServerManager.adoptConnection(this.connectionId, this.connection, this.config.commServerUrl);
    this.connectionAdopted = true; // Mark as adopted
  }

  /**
   * Establish connection to CommServer using raw WebSocket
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

    console.log('[NetworkPlugin] 🔗 Establishing RAW WebSocket connection to CommServer:', this.config.commServerUrl);
    this.connectionState.status = 'connecting';

    try {
      // Use raw WebSocket for CommServer - no one.core plugins needed
      const rawSocket = createWebSocket(this.config.commServerUrl);
      this.connection = rawSocket; // Store raw socket directly
      this.connectionId = `conn-${this.generateConnectionId()}`;
      
      // Configure WebSocket to handle binary messages properly
      if (rawSocket.binaryType !== undefined) {
        rawSocket.binaryType = 'arraybuffer'; // Ensure binary messages are received as ArrayBuffer
        console.log(`[NetworkPlugin] 🔧 WebSocket binary type set to: ${rawSocket.binaryType}`);
      }

      console.log(`[NetworkPlugin] 🔌 Raw WebSocket connection ${this.connectionId} created.`);
      
      // Set up event listeners on raw WebSocket
      rawSocket.onopen = () => {
        console.log(`[NetworkPlugin] 🟢 Connection ${this.connectionId} opened`);
        this.isConnected = true;
        this.connectionState.status = 'connected';
        this.connectionState.lastConnected = new Date();
        this.connectionState.reconnectAttempts = 0;
        
        this.onConnected.emit(this.connectionId);
        this.adoptConnectionWhenReady();
      };

      rawSocket.onmessage = (event) => {
        const data = event.data;
        console.log(`[NetworkPlugin] 📥 RECV [${this.connectionId}]:`, data);
        console.log(`[NetworkPlugin] 🔍 Message type: ${typeof data}, constructor: ${data?.constructor?.name}`);
      
        // Handle CommServer responses (can be text, binary, or JSON)
        let message;
        try {
          // Handle binary data (ArrayBuffer, Uint8Array, etc.)
          if (data instanceof ArrayBuffer || data instanceof Uint8Array || 
              (data && typeof data === 'object' && data.constructor && 
               (data.constructor.name === 'ArrayBuffer' || data.constructor.name === 'Uint8Array'))) {
            console.log(`[NetworkPlugin] 📦 Received binary message, length: ${data.byteLength || data.length}`);
      
            // CRITICAL FIX: Handle encrypted binary data during pairing protocol
            if (this.encryptionEnabled && this.symmetricKey) {
              console.log(`[NetworkPlugin] 🔐 Binary data received on encrypted connection`);
              console.log(`[NetworkPlugin] ⚠️ XOR decryption removed - incompatible with one.models`);
              console.log(`[NetworkPlugin] 🔄 Use ConnectionsModel.pairing for proper decryption`);
              
              // Pass binary data as-is to protocol layer
              message = { 
                command: 'binary_data', 
                data: data,
                length: data.byteLength || data.length 
              };
            } else {
              // No encryption - treat as raw binary data
              console.log(`[NetworkPlugin] 📦 Raw binary data (no encryption)`);
              message = { 
                command: 'binary_data', 
                data: data,
                length: data.byteLength || data.length 
              };
            }
          }
          // Handle empty data or empty arrays gracefully
          else if (!data || data === '' || (Array.isArray(data) && data.length === 0)) {
            console.log(`[NetworkPlugin] 📭 Received empty message, treating as keep-alive`);
            message = { command: 'keep_alive', status: 'empty' };
          } else {
            // Try to parse as JSON first
            message = typeof data === 'string' ? JSON.parse(data) : data;
            
            // Handle empty array case specifically
            if (Array.isArray(message) && message.length === 0) {
              console.log(`[NetworkPlugin] 📭 Received empty array, treating as keep-alive`);
              message = { command: 'keep_alive', status: 'empty_array' };
            }
          }
        } catch (e) {
          console.log(`[NetworkPlugin] 🔄 JSON parse failed, handling as plain text:`, (e as Error).message);
          // If not JSON, treat as plain text response
          if (typeof data === 'string') {
            // Convert common CommServer plain text responses to structured messages
            if (data.includes('register') && data.includes('success')) {
              message = { command: 'register_success', status: 'success', originalMessage: data };
            } else if (data === 'ready' || data.includes('ready')) {
              message = { command: 'authentication_success', status: 'ready', originalMessage: data };
            } else if (data.includes('auth') && data.includes('success')) {
              message = { command: 'authentication_success', status: 'success', originalMessage: data };
            } else {
              message = { command: 'server_response', message: data, status: 'unknown' };
            }
            console.log(`[NetworkPlugin] 🔄 Converted plain text to structured message:`, message);
          } else {
            // Handle other data types
            console.log(`[NetworkPlugin] 🔄 Non-string data received, type:`, typeof data);
            message = { command: 'unknown_data', data: data, dataType: typeof data };
          }
        }
        
        // Send to CommServerManager
        if (this.commServerManager) {
          // Handle async message processing
          this.commServerManager.handleMessage(this.connectionId, message, this.connection)
            .catch((error: Error) => {
              console.error('[NetworkPlugin] ❌ Error handling message:', error);
            });
        }
      };

      rawSocket.onclose = (event) => {
        console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed:`, event.reason || 'No reason provided');
        this.isConnected = false;
        this.handleConnectionClose(this.connectionId);
      };

      rawSocket.onerror = (event) => {
        console.error(`[NetworkPlugin] ❌ Connection ${this.connectionId} error event:`, event);
        
        // Extract more details about the error
        let errorMessage = `WebSocket error: ${event.type}`;
        
        // Safely check for error properties (different WebSocket implementations have different properties)
        const errorEvent = event as any;
        if (errorEvent.error) {
          errorMessage += ` - ${errorEvent.error}`;
        }
        if (errorEvent.message) {
          errorMessage += ` - ${errorEvent.message}`;
        }
        
        // Check for specific binary message errors
        const errorString = event.toString();
        if (errorString.includes('binary message') || errorString.includes('not a binary message')) {
          console.error(`[NetworkPlugin] 🔍 Binary message error detected - this suggests protocol mismatch`);
          errorMessage += ' (Binary message protocol mismatch)';
        }
        
        const error = new Error(errorMessage);
        console.error(`[NetworkPlugin] ❌ Connection ${this.connectionId} error:`, error);
        this.handleConnectionError(this.connectionId, error);
      };

      // Wait for connection to open
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Connection timeout'));
        }, 10000);

        rawSocket.onopen = () => {
          clearTimeout(timeout);
          console.log(`[NetworkPlugin] 🟢 Raw WebSocket ${this.connectionId} opened`);
          this.isConnected = true;
      this.connectionState.status = 'connected';
      this.connectionState.lastConnected = new Date();
      this.connectionState.reconnectAttempts = 0;

      this.onConnected.emit(this.connectionId);
          this.adoptConnectionWhenReady();
          resolve();
        };

        rawSocket.onerror = (event) => {
          clearTimeout(timeout);
          const error = new Error(`WebSocket connection failed: ${event.type}`);
          reject(error);
        };
      });
      
    } catch (error) {
      console.error('[NetworkPlugin] ❌ WebSocket connection failed:', error);
      
      // Clean up connection on failure
      if (this.connection) {
        try {
          this.connection.close();
          console.log('[NetworkPlugin] 🧹 WebSocket closed due to error');
        } catch (closeError) {
          console.error('[NetworkPlugin] ❌ Error closing WebSocket:', closeError);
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
   * Generate unique connection ID
   */
  private generateConnectionId(): string {
    return Math.random().toString(36).substr(2, 9);
  }

  /**
   * Sends a message using raw WebSocket
   */
  public sendMessage(message: any): void {
    if (!this.connection) {
      console.error('[NetworkPlugin] Cannot send message - connection not available');
      return;
    }

    try {
      const jsonString = JSON.stringify(message);
      console.log(`[NetworkPlugin] 📤 SEND [${this.connectionId}]:`, message);
      this.connection.send(jsonString);
    } catch (error) {
      console.error(`[NetworkPlugin] ❌ Error sending message:`, error);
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
      this.reconnectTimer = null;
    }
    
    // Close raw WebSocket
    if (this.connection) {
      try {
        this.connection.close(1000, 'Disconnect requested');
        console.log('[NetworkPlugin] Connection closed');
      } catch (error) {
        console.error('[NetworkPlugin] Error closing connection:', error);
      }
      this.connection = undefined;
    }
    
    // Update state
    this.connectionState.status = 'disconnected';
    this.connectionId = '';
    this.connectionAdopted = false; // Reset adoption flag
    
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
    if (this.connection.state.currentState !== 'open') {
      throw new Error(`Connection not open (state: ${this.connection.state.currentState})`);
    }

    console.log('[NetworkPlugin] 🔍 SEND MESSAGE DEBUG:');
    console.log('[NetworkPlugin] 🔍   - Message command:', message.command);
    console.log('[NetworkPlugin] 🔍   - Message keys:', Object.keys(message));
    console.log('[NetworkPlugin] 🔍   - Connection state:', this.connection.state.currentState);
    console.log('[NetworkPlugin] 🔍   - JSON length:', JSON.stringify(message).length);
    console.log('[NetworkPlugin] 🔍   - JSON preview:', JSON.stringify(message));

    try {
      // Send JSON message via Connection
      console.log(`[NetworkPlugin] 📤 SEND JSON [${this.connectionId}] #${NetworkPlugin.connectionCounter}: ${JSON.stringify(message)}`);
      this.connection.send(message);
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
    console.log(`[NetworkPlugin] 🔴 Connection ${connectionId} closed`);
    this.connectionState.status = 'disconnected';
    this.connectionAdopted = false; // Reset adoption flag
    this.scheduleReconnect();
  }

  private handleConnectionOpen(connectionId: string): void {
    console.log(`[NetworkPlugin] 🟢 Connection ${connectionId} opened`);
    this.connectionState.status = 'connected';
    this.adoptConnectionWhenReady();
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
   * Send communication_request to establish peer connection
   * This is the actual CommServer protocol message for connecting to a peer
   */
  public async sendCommunicationRequest(sourcePublicKey: string, targetPublicKey: string): Promise<void> {
    if (!this.connection) {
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

  public getMyPublicKey(): string | undefined {
    return this.myPublicKey;
  }

  /**
   * Get the raw connection object for ConnectionsModel pairing handoff
   */
  public getRawConnection(connectionId: string): WebSocket | null {
    if (connectionId === this.connectionId && this.connection) {
      console.log('[NetworkPlugin] 🔗 Returning raw connection for pairing handoff:', connectionId);
      return this.connection;
    }
    console.warn('[NetworkPlugin] ⚠️ No raw connection found for ID:', connectionId);
    return null;
  }

  /**
   * Check if message is binary response from CommServer
   */
  private isCommServerBinaryResponse(message: any): boolean {
    // Check if message is binary data (Uint8Array, ArrayBuffer, or Buffer)
    return message instanceof Uint8Array || 
           message instanceof ArrayBuffer || 
           (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(message)) ||
           (typeof message === 'string' && message.startsWith('BINARY:'));
  }

  /**
   * Handle binary responses from CommServer (likely encrypted authentication_success)
   */
  private handleCommServerBinaryResponse(message: any): void {
    console.log('[NetworkPlugin] 🔐 Handling CommServer binary response');
    
    // For CommServer protocol, binary responses are likely encrypted authentication_success
    // Create a synthetic authentication_success message for the protocol handler
    const fakeAuthSuccess = {
      command: 'authentication_success',
      encrypted: true,
      originalData: message
    };
    
    console.log('[NetworkPlugin] 🔐 Treating binary data as encrypted authentication_success');
    if (this.commServerManager) {
      this.commServerManager.handleMessage(this.connectionId, fakeAuthSuccess, this.connection);
    }
  }

  // Encryption support
  public enableEncryption(symmetricKey: Uint8Array): void {
    this.encryptionEnabled = true;
    this.symmetricKey = symmetricKey;
    console.log('[NetworkPlugin] Encryption enabled');
  }

  /**
   * XOR decryption removed - incompatible with one.models
   * Use ConnectionsModel.pairing for proper encryption/decryption
   */
  private decryptMessage(message: any): any {
    console.log('[NetworkPlugin] ❌ XOR decryption removed - use ConnectionsModel.pairing');
    throw new Error('XOR decryption removed - incompatible with one.models');
  }
} 