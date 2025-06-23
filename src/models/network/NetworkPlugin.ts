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

import { createWebSocket } from '@refinio/one.core/lib/system/websocket.js';
import { CommServerManager } from './CommServerManager';

export class NetworkPlugin {
  private static connectionCounter = 0;
  private static globalPingDisabled = false; // Global flag to disable ping during pairing
  
  public connectionId: string;
  private rawSocket: any | null = null; // Use any for platform abstraction
  private commServerManager: CommServerManager | null = null;
  private isConnected: boolean = false;
  private connectionAdopted: boolean = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number;
  private reconnectInterval: number;
  private keepAliveInterval: number;
  private encryptionEnabled: boolean = false;
  private symmetricKey: Uint8Array | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private handoffComplete: boolean = false; // Disable reconnection after handoff to ConnectionsModel
  private messageHandlingDisabled: boolean = false; // Disable message handling for ConnectionsModel handoff

  constructor(private config: NetworkPluginConfig, private appModel: any) {
    this.connectionId = `conn-${NetworkPlugin.connectionCounter++}`;
    this.keepAliveInterval = config.keepAliveInterval || 60000;
    this.reconnectInterval = config.reconnectInterval || 30000;
    this.maxReconnectAttempts = config.maxReconnectAttempts || 5;
    console.log(`[NetworkPlugin] Created: ${this.connectionId}`);
  }

  async connect(): Promise<void> {
    console.log(`[NetworkPlugin] 🔗 Establishing WebSocket connection via one.core platform abstraction: ${this.config.serverUrl}`);
    
    try {
      // Use one.core platform abstraction for WebSocket - only takes URL parameter
      this.rawSocket = await createWebSocket(this.config.serverUrl);
      
      // Set binary type if the platform supports it
      if (this.rawSocket.binaryType !== undefined) {
        this.rawSocket.binaryType = 'arraybuffer';
        console.log(`[NetworkPlugin] 🔧 WebSocket binary type set to: ${this.rawSocket.binaryType}`);
      }
      
      console.log(`[NetworkPlugin] 🔌 WebSocket connection ${this.connectionId} created.`);
      
      this.rawSocket.onopen = () => {
        console.log(`[NetworkPlugin] 🟢 WebSocket ${this.connectionId} opened`);
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.adoptConnectionWhenReady();
      };

      this.rawSocket.onmessage = (event: any) => {
        let data = event.data;
        console.log(`[NetworkPlugin] 📥 RECV [${this.connectionId}]:`, data);
        console.log(`[NetworkPlugin] 🔍 Message type: ${typeof data}, constructor: ${data?.constructor?.name}`);

        // Handle CommServer responses (can be text, binary, or JSON)
        let message;

        if (typeof data === 'string') {
          // Handle raw ping/pong messages first (common with CommServer)
          if (data.trim() === 'ping') {
            console.log('[NetworkPlugin] 💓 Received raw ping from server - replying immediately');
            try {
              if (this.rawSocket && this.rawSocket.readyState === 1) { // OPEN state
                this.rawSocket.send('pong');
                console.log('[NetworkPlugin] 💓 Sent raw pong response');
              }
            } catch (error) {
              console.error('[NetworkPlugin] ❌ Failed to send pong:', error);
            }
            return; // Don't forward ping messages to protocol layer
          }
          
          if (data.trim() === 'pong') {
            console.log('[NetworkPlugin] 💓 Received pong from server');
            return; // Don't forward pong messages to protocol layer
          }
          
          try {
            message = JSON.parse(data);
          } catch (e) {
            console.log(`[NetworkPlugin] 📄 Raw text message: ${data}`);
            message = { command: 'raw_text', data: data };
          }
        } else if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
          // Handle binary data - pass as-is to protocol layer
          const dataLength = data instanceof ArrayBuffer ? data.byteLength : data.length;
          console.log(`[NetworkPlugin] 📦 Binary data received, length: ${dataLength}`);
          message = { 
            command: 'binary_data', 
            data: data,
            length: dataLength
          };
        } else {
          console.log(`[NetworkPlugin] ❓ Unknown data type:`, typeof data);
          message = { command: 'unknown_data', data: data };
        }

        // Handle ping/pong for keep-alive - respond immediately
        if (message && typeof message === 'object' && message.command === 'ping') {
          console.log('[NetworkPlugin] 💓 Received ping from server - replying immediately');
          try {
            // Send pong directly via platform abstraction
            if (this.rawSocket && this.rawSocket.readyState === 1) { // OPEN state
              this.rawSocket.send(JSON.stringify({ command: 'pong' }));
              console.log('[NetworkPlugin] 💓 Sent pong response');
            }
          } catch (error) {
            console.error('[NetworkPlugin] ❌ Failed to send pong:', error);
          }
          return; // Don't forward ping messages to protocol layer
        }

        // Start keep-alive after authentication success
        if (message && message.command === 'authentication_success') {
          const pingInterval = message.pingInterval || 25000;
          console.log(`[NetworkPlugin] 💓 Starting keep-alive pings every ${pingInterval}ms`);
          this.startKeepAlive(pingInterval);
        }

        // Forward message to protocol flow manager (unless disabled for ConnectionsModel handoff)
        if (this.commServerManager && !this.messageHandlingDisabled) {
          this.commServerManager.handleMessage(this.connectionId, message, this.rawSocket);
        } else if (this.messageHandlingDisabled) {
          console.log(`[NetworkPlugin] 🔇 Message handling disabled - ConnectionsModel should handle this message`);
        }
      };

      this.rawSocket.onclose = (event: any) => {
        console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed: ${event.reason || 'Unknown reason'}`);
        this.handleDisconnection();
      };

      this.rawSocket.onerror = (error: any) => {
        console.error(`[NetworkPlugin] ❌ Connection ${this.connectionId} error:`, error);
        this.handleDisconnection();
      };

    } catch (error) {
      console.error(`[NetworkPlugin] Failed to create WebSocket connection:`, error);
      throw error;
    }
  }

  private adoptConnectionWhenReady(): void {
    console.log(`[NetworkPlugin] 🔍 adoptConnectionWhenReady() called`);
    console.log(`[NetworkPlugin] 🔍   - commServerManager available: ${!!this.commServerManager}`);
    console.log(`[NetworkPlugin] 🔍   - connection available: ${!!this.rawSocket}`);
    console.log(`[NetworkPlugin] 🔍   - connectionId available: ${!!this.connectionId}`);
    console.log(`[NetworkPlugin] 🔍   - isConnected: ${this.isConnected}`);
    console.log(`[NetworkPlugin] 🔍   - connectionAdopted: ${this.connectionAdopted}`);

    if (this.commServerManager && this.isConnected && !this.connectionAdopted) {
      console.log(`[NetworkPlugin] 🚀 Adopting connection ${this.connectionId} with CommServerManager`);
      // Pass the raw socket and URL to CommServerManager
      this.commServerManager.adoptConnection(this.connectionId, this.rawSocket!, this.config.serverUrl);
      this.connectionAdopted = true;
    }
  }

  setCommServerManager(manager: CommServerManager): void {
    this.commServerManager = manager;
    this.adoptConnectionWhenReady();
  }

  setIdentity(identity: { personId: string; publicKey: string; instanceId?: string }): void {
    console.log(`[NetworkPlugin] 🔑 Identity set: ${JSON.stringify({
      hasPersonId: !!identity.personId,
      hasPublicKey: !!identity.publicKey,
      hasInstanceId: !!identity.instanceId
    })}`);
    // Store identity for potential future use
    // For now, NetworkPlugin doesn't need to store identity since CommServerManager handles it
  }

  setMessageHandler(handler: (message: any, connectionId: string) => void): void {
    console.log(`[NetworkPlugin] 📨 Message handler set: ${typeof handler}`);
    // Store message handler for routing incoming messages
    // For now, NetworkPlugin doesn't need to store the handler since CommServerManager handles message routing
  }

  sendMessage(message: any): void {
    this.sendMessageInternal(message);
  }

  private sendMessageInternal(message: any): void {
    if (!this.rawSocket || this.rawSocket.readyState !== 1) { // OPEN state
      console.error(`[NetworkPlugin] Cannot send message - connection not ready`);
      throw new Error('Connection not ready');
    }

    // Send JSON message directly - no encryption for now
    const jsonString = JSON.stringify(message);
    console.log(`[NetworkPlugin] 📤 SEND JSON [${this.connectionId}]: ${jsonString}`);
    this.rawSocket.send(jsonString);
  }

  sendBinaryData(data: ArrayBuffer | Uint8Array): void {
    if (!this.rawSocket || this.rawSocket.readyState !== 1) { // OPEN state
      console.error(`[NetworkPlugin] Cannot send binary data - connection not ready`);
      throw new Error('Connection not ready');
    }

    const dataLength = data instanceof ArrayBuffer ? data.byteLength : data.length;
    console.log(`[NetworkPlugin] 📤 SEND BINARY [${this.connectionId}] (${dataLength} bytes)`);
    this.rawSocket.send(data);
  }

  private sendPing(): void {
    try {
      // Send ping directly via platform abstraction
      if (this.rawSocket && this.rawSocket.readyState === 1) { // OPEN state
        this.rawSocket.send(JSON.stringify({ command: 'ping' }));
        console.log('[NetworkPlugin] 💓 Sent ping to server');
      }
    } catch (error) {
      console.error('[NetworkPlugin] Failed to send ping:', error);
    }
  }

  private startKeepAlive(intervalMs: number): void {
    this.stopKeepAlive();
    this.pingTimer = setInterval(() => {
      if (this.isConnected) {
        this.sendPing();
      }
    }, intervalMs);
    console.log(`[NetworkPlugin] 💓 Keep-alive started with ${intervalMs}ms interval`);
  }

  private stopKeepAlive(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
      console.log('[NetworkPlugin] 💓 Keep-alive stopped');
    }
  }

  enableEncryption(key: Uint8Array): void {
    this.encryptionEnabled = true;
    this.symmetricKey = key;
    console.log('[NetworkPlugin] Encryption enabled');
  }

  private handleDisconnection(): void {
    console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed`);
    this.isConnected = false;
    this.connectionAdopted = false;
    this.stopKeepAlive();
    
    // Don't reconnect if handoff to ConnectionsModel is complete
    if (this.handoffComplete) {
      console.log(`[NetworkPlugin] ✅ Handoff complete - no reconnection needed, ConnectionsModel handles all networking`);
      return;
    }
    
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(`[NetworkPlugin] Scheduling reconnect attempt ${this.reconnectAttempts} in ${this.reconnectInterval}ms`);
      this.reconnectTimer = setTimeout(() => {
        this.attemptReconnection();
      }, this.reconnectInterval);
    } else {
      console.log(`[NetworkPlugin] Max reconnection attempts (${this.maxReconnectAttempts}) reached`);
    }
  }

  private async attemptReconnection(): Promise<void> {
    console.log(`[NetworkPlugin] Attempting reconnection...`);
    try {
      await this.connect();
    } catch (error) {
      console.error(`[NetworkPlugin] Reconnection failed:`, error);
    }
  }

  disconnect(): void {
    this.stopKeepAlive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    
    if (this.rawSocket) {
      this.rawSocket.close();
      this.rawSocket = null;
    }
    
    this.isConnected = false;
    this.connectionAdopted = false;
  }

  isConnectionReady(): boolean {
    return this.isConnected && this.connectionAdopted;
  }

  markHandoffComplete(): void {
    console.log(`[NetworkPlugin] 🎯 Marking handoff complete - disabling reconnection`);
    this.handoffComplete = true;
  }

  disableMessageHandling(): void {
    console.log(`[NetworkPlugin] 🔇 Disabling message handling for ConnectionsModel handoff`);
    this.messageHandlingDisabled = true;
  }

  // Global ping control for pairing protocol
  static disableGlobalPing(): void {
    console.log('[NetworkPlugin] 🔇 GLOBAL: Disabling ping on ALL NetworkPlugin instances for pairing');
    NetworkPlugin.globalPingDisabled = true;
  }

  static enableGlobalPing(): void {
    console.log('[NetworkPlugin] 💓 GLOBAL: Re-enabling ping on ALL NetworkPlugin instances');
    NetworkPlugin.globalPingDisabled = false;
  }
}

export interface NetworkPluginConfig {
  serverUrl: string;
  keepAliveInterval?: number;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
} 