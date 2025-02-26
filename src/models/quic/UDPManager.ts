/**
 * UDPManager - Manages UDP sockets
 * 
 * This class manages UDP sockets and provides a consistent interface
 * for creating and managing UDP sockets.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import UDPModule from '@refinio/one.core/lib/system/UDPModule.js';
import type { UDPSocket, UDPSocketOptions } from './types';

/**
 * UDPManager - Manages UDP sockets
 * 
 * This class provides a centralized way to create and manage UDP sockets.
 * It tracks all created sockets and ensures proper cleanup on shutdown.
 */
export class UDPManager {
  private _sockets: Map<number, UDPSocket> = new Map();
  private _nextSocketId: number = 1;
  private _initialized: boolean = false;
  
  // Events
  public readonly onSocketCreated = new OEvent<(socket: UDPSocket) => void>();
  public readonly onSocketClosed = new OEvent<(socketId: number) => void>();
  
  constructor() {
    console.debug('[UDPManager] Created');
  }
  
  /**
   * Initialize the UDP manager
   * 
   * This method initializes the UDP manager and ensures it's ready to create sockets.
   */
  async init(): Promise<void> {
    if (this._initialized) {
      console.debug('[UDPManager] Already initialized');
      return;
    }
    
    console.debug('[UDPManager] Initializing');
    
    // Verify that UDPModule is available
    if (!UDPModule) {
      throw new Error('UDPModule not available');
    }
    
    this._initialized = true;
    console.debug('[UDPManager] Initialized');
  }
  
  /**
   * Create a UDP socket
   * 
   * This method creates a new UDP socket with the specified options.
   * It tracks the socket for proper cleanup on shutdown.
   */
  createSocket(options: UDPSocketOptions = {}): UDPSocket {
    if (!this._initialized) {
      throw new Error('UDPManager not initialized');
    }
    
    console.debug('[UDPManager] Creating socket with options:', options);
    
    // Create the socket using UDPModule
    // Use the default export's createSocket method
    const socket = UDPModule.createSocket(options);
    const socketId = this._nextSocketId++;
    
    // Track the socket
    this._sockets.set(socketId, socket);
    
    // Handle socket closure
    const originalClose = socket.close.bind(socket);
    socket.close = async (): Promise<void> => {
      await originalClose();
      this._sockets.delete(socketId);
      this.onSocketClosed.emit(socketId);
      console.debug('[UDPManager] Socket closed:', socketId);
    };
    
    // Emit socket created event
    this.onSocketCreated.emit(socket);
    console.debug('[UDPManager] Socket created:', socketId);
    
    return socket;
  }
  
  /**
   * Get all active sockets
   */
  getSockets(): UDPSocket[] {
    return Array.from(this._sockets.values());
  }
  
  /**
   * Close all sockets
   * 
   * This method closes all active sockets managed by this manager.
   */
  async shutdown(): Promise<void> {
    console.debug('[UDPManager] Shutting down');
    
    // Close all sockets
    const closePromises = Array.from(this._sockets.values()).map(socket => socket.close());
    await Promise.all(closePromises);
    
    // Clear the socket map
    this._sockets.clear();
    this._initialized = false;
    
    console.debug('[UDPManager] Shutdown complete');
  }
} 