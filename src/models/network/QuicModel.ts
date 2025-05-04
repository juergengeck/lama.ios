/**
 * QuicModel - Manages QUIC transport
 * 
 * This model centralizes the initialization and management of QUIC transport,
 * following the one.models pattern for consistency with other models.
 * It depends on UdpModel for network communication.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { setPlatformForQt, getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import { UdpModel, type UdpSocket, type UdpSocketOptions, type UdpRemoteInfo } from './UdpModel';
import { Buffer } from 'buffer';
import Debug from 'debug';
import { Platform } from 'react-native';
import { EventEmitter } from 'events';
import { initializeQuicTransport } from './setup';

// Import createBasicTransport from setup
import { createBasicTransport } from './setup';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:quic:model');

/**
 * Augment the QuicTransport type to include EventEmitter methods
 * This solves type checking issues with the current implementation
 */
declare module '@refinio/one.core/lib/system/quic-transport.js' {
  interface QuicTransport {
    on(event: string, listener: (...args: any[]) => void): this;
    once(event: string, listener: (...args: any[]) => void): this;
    off(event: string, listener: (...args: any[]) => void): this;
    emit(event: string, ...args: any[]): boolean;
  }
}

/**
 * QUIC Transport options
 */
export interface QuicTransportOptions {
  maxDatagramSize?: number;
}

/**
 * QuicModel - Manages QUIC transport
 * 
 * This model centralizes the initialization and management of QUIC transport,
 * depending on UdpModel for network communication.
 */
export class QuicModel extends Model {
  // Private properties
  private _quicTransport: QuicTransport | null = null;
  private _udpModel: UdpModel | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _discoverySocket: UdpSocket | null = null;
  private _messageCount: number = 0;
  private _lastMessageTime: number = 0;
  private _discoveryPort: number = 49497; // Default discovery port
  private _ready: boolean = false;
  private _maxDatagramSize: number = 1500; // Default maximum datagram size
  
  // Storage for binary chunks awaiting reassembly
  private _pendingBinaryData: Map<string, {
    chunks: Array<{ index: number, data: Uint8Array }>;
    metadata: {
      id: string;
      type: string;
      name?: string;
      totalChunks: number;
      totalSize: number;
    };
    receivedAt: number;
  }> = new Map();
  
  // Events
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  public readonly onUdpMessage = new OEvent<(msg: Buffer, rinfo: UdpRemoteInfo) => void>();
  public readonly onDiscoverySocketRecreated = new OEvent<() => void>();
  public readonly onLargeBinaryDataReceived = new OEvent<(data: Uint8Array, metadata: any) => void>();
  
  // Singleton instance
  private static _instance: QuicModel | null = null;
  
  // New properties for getDiscoverySocket and createDiscoverySocket methods
  private _gettingDiscoverySocket: boolean = false;
  
  // Add socket reference counting
  private _socketUsers: Map<string, Set<string>> = new Map();
  public readonly onSocketStateChanged = new OEvent<(status: 'created' | 'closed' | 'error', socketId?: string) => void>();
  
  /**
   * Private constructor to enforce singleton pattern.
   * Use QuicModel.getInstance() instead of new QuicModel()
   */
  private constructor() {
    super();
    debug('Created QuicModel singleton instance');
  }
  
  /**
   * Get the singleton instance of QuicModel
   */
  public static getInstance(): QuicModel {
    if (!QuicModel._instance) {
      QuicModel._instance = new QuicModel();
    }
    return QuicModel._instance;
  }
  
  /**
   * Initialize QUIC transport
   * 
   * This method initializes QUIC transport with the UDP model.
   * If already initialized, it returns immediately.
   */
  public async init(options?: QuicTransportOptions): Promise<void> {
    // Check if already initialized
    if (this._initialized) {
      debug('Already initialized');
      return;
    }
    
    // Check if already initializing
    if (this._initializing) {
      debug('Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    debug('Initializing QUIC transport');
    
    try {
      // Set options if provided
      if (options?.maxDatagramSize) {
        this._maxDatagramSize = options.maxDatagramSize;
      }
      
      // Get UDP model instance
      this._udpModel = UdpModel.getInstance();
      
      // Ensure UDP model is initialized
      try {
        if (!this._udpModel.isInitialized()) {
          debug('Initializing UDP Model first');
          await this._udpModel.init();
        }
      } catch (udpError) {
        console.warn('[QuicModel] UDP model initialization failed, but continuing with limited functionality:', udpError);
        // We'll continue even if UDP fails - we'll use fallback implementations
      }
      
      // Initialize QUIC transport
      await this.initQuicTransport();
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      this._ready = true;
      
      // Emit the QUIC ready event
      this.onQuicReady.emit();
      
      debug('QUIC transport initialized successfully');
    } catch (error) {
      this._initializing = false;
      debug('Initialization failed: %o', error);
      
      // Set initialized to true anyway so the app can continue
      this._initialized = true;
      console.warn('[QuicModel] Using fallback implementation due to initialization failure');
      
      // Emit error event
      const err = error instanceof Error ? error : new Error(`Failed to initialize QUIC transport: ${String(error)}`);
      this.onQuicError.emit(err);
    }
  }
  
  /**
   * Check if QUIC transport is initialized
   */
  public isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Check if QUIC transport is ready
   */
  public isReady(): boolean {
    return this._ready;
  }
  
  /**
   * Initialize QUIC transport
   */
  private async initQuicTransport(): Promise<void> {
    debug('Initializing QUIC transport');
    console.log('[QuicModel] Initializing QUIC transport');
    
    if (!this._udpModel) {
      console.warn('[QuicModel] UDP model is null, creating a new instance');
      this._udpModel = UdpModel.getInstance();
    }
    
    try {
      // Use a try/catch for setPlatformForQt in case it throws
      try {
        // Initialize the QUIC transport
        if (!initializeQuicTransport()) {
          console.warn('[QuicModel] initializeQuicTransport failed, using fallback implementation');
          // We'll continue anyway and use a fallback implementation
        }
      } catch (initError) {
        console.warn('[QuicModel] Error during QUIC transport initialization:', initError);
        // We'll continue anyway and use a fallback implementation
      }
      
      // Get the transport (could be real or fallback)
      this._quicTransport = getQuicTransport();
      
      // If no transport is available, create a fallback implementation
      if (!this._quicTransport) {
        console.warn('[QuicModel] No QUIC transport available, creating fallback implementation');
        
        // Use our utility function to create a properly typed fallback implementation
        this._quicTransport = getQuicTransport() || createBasicTransport();
        
        // If still no transport, something is very wrong - but we'll continue with a minimal implementation
        if (!this._quicTransport) {
          console.error('[QuicModel] Failed to create fallback QUIC transport');
        }
      }
      
      // Register event handlers regardless of which implementation we're using
      if (this._quicTransport) {
        this._registerQuicTransportHandlers(this._quicTransport);
      }
      
      return;
    } catch (error) {
      console.error('[QuicModel] Failed to initialize QUIC transport:', error);
      throw error;
    }
  }
  
  /**
   * Register event handlers for QUIC transport
   */
  private _registerQuicTransportHandlers(transport: QuicTransport): void {
    if (!transport) {
      debug('Cannot register handlers for null transport');
      return;
    }
    
    // Verify event emitter methods exist
    if (!transport.on || !transport.emit) {
      debug('Transport does not have proper event emitter methods');
      console.error('[QuicModel] Transport lacks event emitter methods');
      throw new Error('QUIC transport lacks required event emitter methods');
    }
    
    // Connection events
    transport.on('connection', (connection: any) => {
      debug('QUIC connection established: %o', connection);
    });
    
    transport.on('error', (error: any) => {
      debug('QUIC transport error: %o', error);
      this.onQuicError.emit(error instanceof Error ? error : new Error(String(error)));
    });
    
    debug('Registered QUIC transport event handlers');
  }
  
  /**
   * Get the underlying QUIC transport
   */
  public getQuicTransport(): QuicTransport {
    if (!this._quicTransport) {
      throw new Error('QUIC transport not initialized');
    }
    return this._quicTransport;
  }
  
  /**
   * Get the underlying UDP model
   */
  public getUdpModel(): UdpModel {
    if (!this._udpModel) {
      throw new Error('UDP model not initialized');
    }
    return this._udpModel;
  }
  
  /**
   * Create a UDP socket
   * 
   * This convenience method creates a UDP socket through the UDP model.
   * This ensures we always create sockets through UdpModel.
   * @param options Options for the UDP socket
   * @returns A promise resolving to the created UDP socket
   */
  public async createUdpSocket(options: UdpSocketOptions = {}): Promise<UdpSocket> {
    if (!this._udpModel) {
      throw new Error('UDP model not available');
    }
    return await this._udpModel.createSocket(options);
  }
  
  /**
   * Get the maximum datagram size
   */
  public getMaxDatagramSize(): number {
    return this._maxDatagramSize;
  }
  
  /**
   * Set the maximum datagram size
   * Note: This doesn't directly update the QUIC transport,
   * but stores the value for future connections
   */
  public setMaxDatagramSize(size: number): void {
    this._maxDatagramSize = size;
  }
  
  /**
   * Get a UDP socket for discovery
   * 
   * This method creates or returns an existing UDP socket for device discovery.
   * @param port The port to bind to (default: 49497)
   * @param isCredentialSocket Whether this socket is for credential operations
   * @returns A UDP socket for discovery
   */
  async getDiscoverySocket(port?: number, isCredentialSocket: boolean = false): Promise<UdpSocket | null> {
    debug('Getting discovery socket');
    
    try {
      // Ensure UdpModel is initialized
      if (!this._udpModel) {
        this._udpModel = UdpModel.getInstance();
        if (!this._udpModel.isInitialized()) {
          await this._udpModel.init();
        }
      }
      
      // If a credential socket is requested, don't reuse the discovery socket
      if (!isCredentialSocket && this._discoverySocket) {
        debug('Using existing discovery socket');
        return this._discoverySocket;
      }
      
      // Create a new socket
      const newSocket = await this.createDiscoverySocket(port, isCredentialSocket);
      
      // Only store regular discovery sockets in the class property
      if (!isCredentialSocket) {
        this._discoverySocket = newSocket;
      }
      
      return newSocket;
    } catch (error) {
      debug('Error getting discovery socket: %o', error);
      return null;
    }
  }
  
  /**
   * Ensure the socket is safe to use
   * Applies a wrapper around the socket's send method to validate parameters
   */
  private _ensureSafeSocket(socket: UdpSocket): void {
    if (!socket || !socket.send) {
      return;
    }
    
    // Check if send method is already wrapped
    if ((socket.send as any).__safeWrapper) {
      return;
    }
    
    // Store the original send method
    const originalSend = socket.send;
    
    // Define a wrapper that validates parameters
    const safeSocketSend = async function(this: UdpSocket, ...args: any[]): Promise<any> {
      // Most common case - 3 parameters: (message, port, address)
      if (args.length === 3) {
        const [message, port, address] = args;
        
        // Validate required parameters
        if (message === undefined || message === null) {
          throw new Error('Socket send failed: message is required');
        }
        
        if (port === undefined || port === null) {
          throw new Error('Socket send failed: port is required');
        }
        
        if (address === undefined || address === null) {
          throw new Error('Socket send failed: address is required');
        }
        
        // Make sure message is a buffer
        const messageBuffer = typeof message === 'string' ? Buffer.from(message) : message;
        
        // Call original send with validated parameters
        return await originalSend.call(this, messageBuffer, port, address);
      }
      
      // If we get here, we have an unsupported parameter pattern
      throw new Error(`Socket send called with ${args.length} parameters, but only the standard 3-parameter pattern (message, port, address) is supported`);
    };
    
    // Mark the wrapper function
    (safeSocketSend as any).__safeWrapper = true;
    
    // Replace the original send method
    socket.send = safeSocketSend;
  }
  
  /**
   * Create a UDP socket for discovery
   * 
   * @param port The port to bind to (default: 49497)
   * @param isCredentialSocket Whether this socket is for credential operations
   * @returns A UDP socket for discovery
   */
  private async createDiscoverySocket(port?: number, isCredentialSocket: boolean = false): Promise<UdpSocket | null> {
    try {
      // For credential operations, use port 49499, for regular discovery use 49497
      const validPort = isCredentialSocket ? 49499 : 
                       (typeof port === 'number' && !isNaN(port)) ? port : 49497;
      
      console.log(`[QuicModel] Creating ${isCredentialSocket ? 'credential' : 'discovery'} socket on port ${validPort}`);
      
      // Check if port is available before we even try to create a socket
      if (!UdpModel.isPortAvailable(validPort)) {
        console.warn(`[QuicModel] Port ${validPort} is already registered, releasing before socket creation`);
        
        // Use targeted port release if UdpModel is available
        if (this._udpModel) {
          try {
            await this._udpModel.releasePort(validPort);
            console.log(`[QuicModel] Released port ${validPort} before attempting discovery socket creation`);
          } catch (error) {
            console.warn(`[QuicModel] Error during port release:`, error);
          }
        } else {
          // Fallback to registry-only release if UdpModel instance not available
          UdpModel.forceReleasePort(validPort);
        }
        
        // Short wait for OS resources to be released
        console.log(`[QuicModel] Waiting for OS to release socket resources...`);
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      
      // Create socket with options - ensure SO_REUSEADDR is set
      const socketOptions: UdpSocketOptions = {
        type: 'udp4',
        reuseAddr: true, // This sets SO_REUSEADDR
        broadcast: true,
        debugLabel: isCredentialSocket ? 'CredentialSocket' : 'DiscoverySocket'
      };
      
      // Create socket
      const socket = await this._udpModel?.createSocket(socketOptions);
      
      if (!socket) {
        console.error('[QuicModel] Failed to create socket');
        return null;
      }
      
      // Register minimal message handler
      if (socket.on) {
        socket.on('message', (msg, rinfo) => {
          console.log(`[QuicModel] Socket ${socket.id} received message:`, {
            length: msg?.length,
            from: `${rinfo?.address}:${rinfo?.port}`
          });
        });
        
        // Add error handler to log errors
        socket.on('error', (error) => {
          console.error(`[QuicModel] Socket ${socket.id} error:`, error);
        });
      }
      
      // Apply our safe socket wrapper
      this._ensureSafeSocket(socket);
      
      // Bind to port - this will throw an error if binding fails
      try {
        await socket.bind(validPort);
        console.log(`[QuicModel] Socket ${socket.id} bound to port ${validPort}`);
        return socket;
      } catch (bindError) {
        console.error(`[QuicModel] Error binding socket to port ${validPort}:`, bindError);
        
        // Clean up the socket if binding fails
        try {
          await socket.close();
        } catch (closeError) {
          console.error('[QuicModel] Error closing socket after binding failure:', closeError);
        }
        
        // Return null to indicate failure
        return null;
      }
    } catch (error) {
      console.error('[QuicModel] Error creating discovery socket:', error);
      return null;
    }
  }
  
  /**
   * Shut down QUIC transport
   * 
   * This method shuts down QUIC transport and cleans up resources.
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down QUIC transport');
    
    try {
      // Clear users tracking
      this._socketUsers.clear();
      
      // Close the discovery socket if it exists
      if (this._discoverySocket) {
        try {
          await this._discoverySocket.close();
          this.onSocketStateChanged.emit('closed', this._discoverySocket.id?.toString());
        } catch (error) {
          debug('Error closing discovery socket: %o', error);
          // Don't throw here to allow continued cleanup
          this.onSocketStateChanged.emit('error', this._discoverySocket?.id?.toString());
        }
        this._discoverySocket = null;
      }
      
      // Close the QUIC transport if it exists
      if (this._quicTransport) {
        await this._quicTransport.close();
        this._quicTransport = null;
      }
      
      // Mark as not initialized
      this._initialized = false;
      this._ready = false;
      
      debug('QUIC transport shut down successfully');
    } catch (error) {
      debug('Error during shutdown: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to shut down QUIC transport: ${String(error)}`);
      this.onQuicError.emit(err);
      throw err;
    }
  }
  
  /**
   * Ensure the QuicModel is initialized
   * 
   * This static method provides a convenient way to get an initialized QuicModel instance
   * It returns a QuicModel instance that is guaranteed to be properly initialized,
   * or throws an error if initialization fails.
   */
  public static async ensureInitialized(options?: QuicTransportOptions): Promise<QuicModel> {
    const instance = QuicModel.getInstance();
    
    if (!instance.isInitialized()) {
      debug('QuicModel not initialized, initializing now');
      try {
        await instance.init(options);
      } catch (error) {
        debug('Failed to initialize QuicModel: %o', error);
        throw new Error(`Failed to initialize QuicModel: ${String(error)}`);
      }
    }
    
    // Verify the model is ready
    if (!instance.isReady()) {
      throw new Error('QuicModel initialized but not ready for use');
    }
    
    return instance;
  }
  
  /**
   * Test QUIC transport functionality
   * 
   * This method verifies that the transport is correctly initialized and functional.
   * It returns true if the transport passes basic validation tests.
   */
  public async testTransport(): Promise<boolean> {
    debug('Testing QUIC transport');
    
    if (!this._initialized || !this._quicTransport) {
      debug('Transport not initialized, test failed');
      return false;
    }
    
    try {
      // Verify event emitter methods
      if (!this._quicTransport.on || !this._quicTransport.emit) {
        debug('Transport lacks event emitter methods, test failed');
        return false;
      }
      
      // Verify UDP socket creation
      const testSocket = await this.createUdpSocket({
        type: 'udp4',
        reuseAddr: true,
        debugLabel: 'TransportTest'
      });
      
      if (!testSocket) {
        debug('Failed to create test UDP socket');
        return false;
      }
      
      // Close the test socket
      try {
        await testSocket.close();
      } catch (closeError) {
        debug('Warning: Error closing test socket: %o', closeError);
        // Don't fail the test just because of socket close issues
      }
      
      debug('QUIC transport test passed');
      return true;
    } catch (error) {
      debug('Error testing QUIC transport: %o', error);
      return false;
    }
  }
  
  /**
   * Handles incoming UDP messages, detecting and processing chunked binary data
   * This method is called internally by the UDP handler
   */
  private _handleUdpMessage(msg: Buffer, rinfo: UdpRemoteInfo): void {
    debug('Received UDP message from %s:%d (%d bytes)', 
      rinfo.address,
      rinfo.port,
      msg.length
    );
    
    // Check if this is a binary chunk message (must be at least 5 bytes: 4 for length + 1 for data)
    if (msg.length >= 5) {
      try {
        // Extract metadata length from first 4 bytes
        const metadataLength = (msg[0] << 24) | (msg[1] << 16) | (msg[2] << 8) | msg[3];
        
        // Verify we have enough data
        if (msg.length >= 4 + metadataLength) {
          // Extract and parse metadata
          const metadataBytes = msg.slice(4, 4 + metadataLength);
          const metadataStr = new TextDecoder().decode(metadataBytes);
          const metadata = JSON.parse(metadataStr);
          
          // Check if this is a chunked binary message
          if (metadata && metadata.id && metadata.totalChunks && metadata.chunkIndex !== undefined) {
            // Extract chunk data
            const chunkData = new Uint8Array(msg.slice(4 + metadataLength));
            
            // Process the binary chunk
            this._processBinaryChunk(metadata, chunkData);
            return; // Return early since we've handled this as a binary chunk
          }
        }
      } catch (error) {
        // Not a valid binary chunk, proceed with normal message handling
        debug('Error processing potential binary chunk:', error);
      }
    }
    
    // For regular messages, emit the onUdpMessage event
    this.onUdpMessage.emit(msg, rinfo);
  }
  
  /**
   * Process a binary chunk and reassemble if all chunks are received
   */
  private _processBinaryChunk(metadata: any, chunkData: Uint8Array): void {
    const { id, chunkIndex, totalChunks, totalSize, type, name } = metadata;
    
    // Get or create entry for this binary data
    if (!this._pendingBinaryData.has(id)) {
      this._pendingBinaryData.set(id, {
        chunks: [],
        metadata: {
          id,
          type: type || 'binary',
          name,
          totalChunks,
          totalSize
        },
        receivedAt: Date.now()
      });
    }
    
    const pendingData = this._pendingBinaryData.get(id)!;
    
    // Add this chunk if not already present
    if (!pendingData.chunks.some(c => c.index === chunkIndex)) {
      pendingData.chunks.push({
        index: chunkIndex,
        data: chunkData
      });
      
      debug(`Received binary chunk ${chunkIndex + 1}/${totalChunks} for ${id} (${chunkData.length} bytes)`);
      
      // Check if we have all chunks
      if (pendingData.chunks.length === totalChunks) {
        // We have all chunks, reassemble the binary data
        this._reassembleBinaryData(id);
      }
    }
    
    // Cleanup old pending data (5 minutes timeout)
    this._cleanupOldPendingData();
  }
  
  /**
   * Reassemble complete binary data from chunks
   */
  private _reassembleBinaryData(id: string): void {
    const pendingData = this._pendingBinaryData.get(id);
    if (!pendingData) return;
    
    // Sort chunks by index
    pendingData.chunks.sort((a, b) => a.index - b.index);
    
    // Calculate total size
    const totalSize = pendingData.metadata.totalSize;
    
    // Create buffer for complete data
    const completeData = new Uint8Array(totalSize);
    
    // Fill the buffer with chunk data
    let offset = 0;
    for (const chunk of pendingData.chunks) {
      completeData.set(chunk.data, offset);
      offset += chunk.data.length;
    }
    
    debug(`Reassembled binary data ${id} (${totalSize} bytes)`);
    
    // Emit event with complete data and metadata
    this.onLargeBinaryDataReceived.emit(completeData, pendingData.metadata);
    
    // Remove from pending map
    this._pendingBinaryData.delete(id);
  }
  
  /**
   * Cleanup old pending binary data to prevent memory leaks
   */
  private _cleanupOldPendingData(): void {
    const now = Date.now();
    const TIMEOUT = 5 * 60 * 1000; // 5 minutes
    
    for (const [id, data] of this._pendingBinaryData.entries()) {
      if (now - data.receivedAt > TIMEOUT) {
        debug(`Removing stale binary data ${id} (received ${(now - data.receivedAt) / 1000}s ago)`);
        this._pendingBinaryData.delete(id);
      }
    }
  }
  
  /**
   * Sends a large binary blob (like an image) via UDP broadcast by chunking it
   * 
   * This method efficiently handles large binary data by:
   * 1. Chunking it into smaller pieces to stay under MTU limits
   * 2. Using buffer utilities for efficient binary conversion
   * 3. Adding metadata for reassembly on the receiving end
   * 
   * @param data The binary data to send (Uint8Array, like image data)
   * @param port The port to send to
   * @param metadata Optional metadata about the binary data (like file type, size)
   * @returns A promise that resolves when all chunks are sent
   */
  async sendLargeBinaryData(
    data: Uint8Array, 
    port: number, 
    metadata: { type?: string; id?: string; name?: string } = {}
  ): Promise<void> {
    // Validate the input data
    if (!data || !(data instanceof Uint8Array) || data.byteLength === 0) {
      debug('Invalid data provided to sendLargeBinaryData');
      throw new Error('Invalid data: Must provide a non-empty Uint8Array');
    }
    
    debug(`Preparing to send large binary data (${data.byteLength} bytes) to port ${port}`);
    
    // Make sure QUIC model is initialized
    if (!this._initialized) {
      debug('QUIC model not initialized, initializing now');
      try {
        await this.init();
      } catch (error) {
        debug('Failed to initialize QUIC model: %o', error);
        throw new Error(`Cannot send binary data: QUIC initialization failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    // Ensure UDP model is initialized
    if (!this._udpModel || !this._udpModel.isInitialized()) {
      debug('UDP model not initialized, initializing now');
      try {
        // Initialize the UDP model directly instead of using a static method
        this._udpModel = UdpModel.getInstance();
        if (!this._udpModel.isInitialized()) {
          await this._udpModel.init();
        }
      } catch (error) {
        debug('Failed to initialize UDP model: %o', error);
        throw new Error(`Cannot send binary data: UDP initialization failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    let socket: UdpSocket | null = null;
    
    try {
      // Get or create UDP socket
      debug('Getting discovery socket for sending binary data');
      socket = await this.getDiscoverySocket();
      
      if (!socket) {
        throw new Error('Failed to get a valid discovery socket');
      }
      
      const CHUNK_SIZE = Math.min(1400, this._maxDatagramSize - 100); // Keep under MTU size with overhead margin
      const totalChunks = Math.ceil(data.byteLength / CHUNK_SIZE);
      
      debug(`Sending large binary data in ${totalChunks} chunks (total size: ${data.byteLength} bytes)`);
      
      // Generate unique ID for this binary data if not provided
      const id = metadata.id || `binary_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
      
      // Send each chunk with metadata for reassembly
      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, data.byteLength);
        const chunk = data.slice(start, end);
        
        // Create chunk metadata
        const chunkMetadata = {
          id,
          type: metadata.type || 'binary',
          name: metadata.name,
          chunkIndex: i,
          totalChunks,
          chunkSize: chunk.byteLength,
          totalSize: data.byteLength
        };
        
        // Serialize the metadata
        const metadataStr = JSON.stringify(chunkMetadata);
        const metadataBytes = new TextEncoder().encode(metadataStr);
        
        // Create the combined buffer: [4-byte metadata length][metadata][chunk data]
        const combinedBuffer = new Uint8Array(4 + metadataBytes.length + chunk.byteLength);
        
        // Write metadata length as 4 bytes
        combinedBuffer[0] = (metadataBytes.length >> 24) & 0xFF;
        combinedBuffer[1] = (metadataBytes.length >> 16) & 0xFF;
        combinedBuffer[2] = (metadataBytes.length >> 8) & 0xFF;
        combinedBuffer[3] = metadataBytes.length & 0xFF;
        
        // Copy metadata and chunk data
        combinedBuffer.set(metadataBytes, 4);
        combinedBuffer.set(chunk, 4 + metadataBytes.length);
        
        try {
          debug(`Sending chunk ${i+1}/${totalChunks}, size: ${combinedBuffer.byteLength} bytes`);
          
          // Convert to native buffer and send
          const buffer = Buffer.from(combinedBuffer);
          await socket.send(buffer, port, '255.255.255.255');
          
          debug(`Chunk ${i+1}/${totalChunks} sent successfully`);
          
          // Add small delay between chunks to not overwhelm the network
          if (i < totalChunks - 1) {
            await new Promise(resolve => setTimeout(resolve, 5));
          }
        } catch (chunkError) {
          debug(`Error sending chunk ${i+1}/${totalChunks}: ${chunkError}`);
          throw new Error(`Failed to send chunk ${i+1}/${totalChunks}: ${chunkError instanceof Error ? chunkError.message : String(chunkError)}`);
        }
      }
      
      debug(`Successfully sent all ${totalChunks} chunks of binary data (${data.byteLength} bytes)`);
    } catch (error) {
      debug('Error sending large binary data: %o', error);
      throw new Error(`Failed to send large binary data: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Acquire the discovery socket for a specific user
   * 
   * @param userId Unique identifier for the component acquiring the socket
   * @param port Optional port to use (default: this._discoveryPort)
   * @param isCredentialOperation Whether this is for credential operations (uses different port)
   * @returns Promise resolving to the socket or null if acquisition failed
   */
  async acquireDiscoverySocket(userId: string, port?: number, isCredentialOperation: boolean = false): Promise<UdpSocket | null> {
    try {
      const socketType = isCredentialOperation ? 'credential' : 'discovery';
      console.log(`[QuicModel] Acquiring ${socketType} socket for user ${userId}`);
      
      // Don't allow concurrent acquisitions
      if (this._gettingDiscoverySocket) {
        console.log(`[QuicModel] Socket acquisition already in progress, queuing request for user ${userId}`);
        
        // Wait for the current acquisition to complete with a timeout
        let timeoutCount = 0;
        while (this._gettingDiscoverySocket && timeoutCount < 30) {
          await new Promise(resolve => setTimeout(resolve, 100));
          timeoutCount++;
        }
        
        // If we timed out but the socket exists, return it
        if (this._gettingDiscoverySocket && this._discoverySocket) {
          console.warn(`[QuicModel] Timed out waiting for socket acquisition, but socket exists, returning for user ${userId}`);
          
          // Track this user
          if (!this._socketUsers.has(socketType)) {
            this._socketUsers.set(socketType, new Set());
          }
          
          this._socketUsers.get(socketType)?.add(userId);
          this._ensureSafeSocket(this._discoverySocket);
          return this._discoverySocket;
        } else if (this._gettingDiscoverySocket) {
          console.error(`[QuicModel] Timed out waiting for socket acquisition and no socket available for user ${userId}`);
          return null;
        }
      }
      
      // Set flag to indicate we're getting a socket
      this._gettingDiscoverySocket = true;
      
      try {
        // For credential operations, we'll use a dedicated fixed port
        // ESP32 will send response back to the source port, so we need a consistent one
        const actualPort = port;
        
        // Create or get existing socket, passing the credential operation flag
        const socket = await this.getDiscoverySocket(actualPort, isCredentialOperation);
        
        // If we failed to get a socket, return null
        if (!socket) {
          console.error(`[QuicModel] Failed to acquire ${socketType} socket for user ${userId}`);
          this._gettingDiscoverySocket = false;
          return null;
        }
        
        // Track this user
        if (!this._socketUsers.has(socketType)) {
          this._socketUsers.set(socketType, new Set());
        }
        
        // Add this user to the set
        this._socketUsers.get(socketType)?.add(userId);
        
        // Clear flag
        this._gettingDiscoverySocket = false;
        
        return socket;
      } catch (error) {
        this._gettingDiscoverySocket = false;
        throw error;
      }
    } catch (error) {
      console.error(`[QuicModel] Error acquiring socket for user ${userId}:`, error);
      debug('Error acquiring discovery socket: %s', error instanceof Error ? error.message : String(error));
      return null;
    }
  }
  
  /**
   * Release the discovery socket for a specific user
   * 
   * @param userId Unique identifier for the component releasing the socket
   * @param isCredentialOperation Whether this is for credential operations
   */
  async releaseDiscoverySocket(userId: string, isCredentialOperation: boolean = false): Promise<void> {
    try {
      const socketType = isCredentialOperation ? 'credential' : 'discovery';
      debug(`Releasing ${socketType} socket for user: %s`, userId);
      console.log(`[QuicModel] Releasing ${socketType} socket for user: ${userId}`);
      
      // Get the users set
      const users = this._socketUsers.get(socketType);
      
      if (!users) {
        console.log(`[QuicModel] No active users for ${socketType} socket`);
        
        // Even if there are no tracked users, we should close the socket if it exists
        // This handles cases where socket tracking is out of sync
        if (this._discoverySocket) {
          console.warn(`[QuicModel] Socket exists but has no tracked users, closing it`);
          await this.closeDiscoverySocket();
        }
        return;
      }
      
      // Remove this user
      users.delete(userId);
      console.log(`[QuicModel] Socket released for user: ${userId}`);
      console.log(`[QuicModel] Remaining socket users:`, Array.from(users));
      
      // If no more users, close the socket
      if (users.size === 0) {
        console.log(`[QuicModel] No more users for ${socketType} socket, closing it`);
        await this.closeDiscoverySocket();
      } else if (userId === 'DeviceDiscoveryModel' && socketType === 'discovery') {
        // Special handling for DeviceDiscoveryModel - it's the primary user of discovery socket
        // If it's releasing the socket, we should close the socket immediately
        console.log('[QuicModel] Primary user DeviceDiscoveryModel released socket, closing immediately');
        await this.closeDiscoverySocket();
      }
    } catch (error) {
      debug('Error releasing socket: %s', error instanceof Error ? error.message : String(error));
      console.error(`[QuicModel] Error releasing socket for user ${userId}:`, error);
    }
  }
  
  /**
   * Check the socket state and clean up if needed
   * This handles cases where we might have orphaned sockets
   */
  private checkSocketState(): void {
    try {
      // If socket exists but has no users or QuicModel isn't initialized, clean up
      if (this._discoverySocket && (!this._socketUsers.has('discovery') || this._socketUsers.get('discovery')?.size === 0)) {
        console.warn('[QuicModel] Found orphaned discovery socket, cleaning up');
        this.closeDiscoverySocket().catch(error => {
          console.error('[QuicModel] Error cleaning up orphaned socket:', error);
        });
      }
    } catch (error) {
      console.error('[QuicModel] Error checking socket state:', error);
    }
  }
  
  /**
   * Close the discovery socket
   * This should only be called by releaseDiscoverySocket when no users remain
   */
  private async closeDiscoverySocket(): Promise<void> {
    try {
      debug('Closing discovery socket');
      console.log('[QuicModel] Closing discovery socket');
      
      if (!this._discoverySocket) {
        debug('No discovery socket to close');
        console.log('[QuicModel] No discovery socket to close');
        return;
      }
      
      // Store the socket ID and port for logging and cleanup
      const socketId = this._discoverySocket.id?.toString();
      const socketPort = this._discoverySocket.port;
      
      // First remove all event listeners to prevent any callbacks during closure
      try {
        // We can't easily remove all listeners since we don't have references to them
        // Just log that we're closing the socket with potential listeners still attached
        console.log('[QuicModel] Closing socket (note: event listeners may still be attached)');
      } catch (error) {
        console.warn('[QuicModel] Error preparing socket for closure:', error);
      }
      
      // Store reference locally and clear the class property to prevent reuse
      const socketToClose = this._discoverySocket;
      this._discoverySocket = null;
      
      // Now try to close the socket
      try {
        await socketToClose.close();
        console.log('[QuicModel] Discovery socket closed successfully');
        this.onSocketStateChanged.emit('closed', socketId);
      } catch (error) {
        debug('Error closing discovery socket: %o', error);
        console.error('[QuicModel] Error closing discovery socket:', error);
        this.onSocketStateChanged.emit('error', socketId);
      }
      
      // Force release the port from the registry to ensure it's available for future use
      if (socketPort !== undefined) {
        console.log(`[QuicModel] Ensuring port ${socketPort} is released from registry`);
        UdpModel.forceReleasePort(socketPort);
      }
      
      // Clear all tracked users
      this._socketUsers.delete('discovery');
      
      // Set a flag to indicate socket is closed and available for new connections
      this._gettingDiscoverySocket = false;
      
      // Wait briefly for OS resources to be released
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (error) {
      debug('Error in closeDiscoverySocket: %o', error);
      console.error('[QuicModel] Error in closeDiscoverySocket:', error);
      
      // Reset state even if an error occurred
      this._discoverySocket = null;
      this._socketUsers.delete('discovery');
      this._gettingDiscoverySocket = false;
    }
  }
  
  /**
   * Send a credential packet to a device and wait for acknowledgment
   * Uses socket pooling for proper lifecycle management
   * 
   * @param data The data to send (credential packet as string)
   * @param address The target device address
   * @param port The target device port
   * @param timeoutMs Timeout in milliseconds to wait for response
   * @returns Promise resolving to success status and optional response
   */
  public async sendCredentialPacket(
    data: string, 
    address: string, 
    port: number,
    timeoutMs: number = 5000
  ): Promise<{success: boolean, response?: any}> {
    // Use a consistent socket ID for credential operations
    const socketUserId = 'credential-operations';
    let socket: UdpSocket | null = null;
    
    try {
      console.log(`[QuicModel] Sending credential packet to ${address}:${port}`);
      
      // Get a socket from the pool or create one if needed - use dedicated credential port
      // Use port 49499 for the local port binding as well, to match the ESP32's credential port
      socket = await this.acquireDiscoverySocket(socketUserId, 49499, true);
      if (!socket) {
        console.error('[QuicModel] Failed to acquire credential socket');
        throw new Error('Failed to acquire credential socket');
      }
      
      console.log(`[QuicModel] Acquired socket ${socket.id} for credential operation (local port: ${socket.port || 'unknown'})`);
      
      // Send the packet
      await socket.send(data, port, address);
      console.log(`[QuicModel] Sent credential data to ${address}:${port} from local port ${socket.port || 'unknown'}`);
      
      // Wait for response with timeout
      const result = await new Promise<{success: boolean, response?: any}>((resolve) => {
        const timeoutId = setTimeout(() => {
          console.log(`[QuicModel] Credential operation timed out after ${timeoutMs}ms`);
          resolve({success: false});
        }, timeoutMs);
        
        const handleMessage = (msg: Buffer, rinfo: UdpRemoteInfo) => {
          if (rinfo.address === address) {
            try {
              const response = JSON.parse(msg.toString());
              console.log(`[QuicModel] Received message from ${rinfo.address}:${rinfo.port}:`, response);
              
              if (response.type === 'credential_ack') {
                console.log(`[QuicModel] Received credential ack: ${JSON.stringify(response)}`);
                clearTimeout(timeoutId);
                if (socket) {
                  socket.removeListener('message', handleMessage);
                }
                resolve({success: !!response.success, response});
              }
            } catch (e) {
              // Ignore parsing errors
              console.warn(`[QuicModel] Error parsing message:`, e);
            }
          }
        };
        
        if (socket) {
          socket.on('message', handleMessage);
          console.log(`[QuicModel] Waiting for credential acknowledgment from ${address}:${port} on local port ${socket.port || 'unknown'}`);
        } else {
          // Resolve immediately if no socket available
          console.error('[QuicModel] No socket available for credential acknowledgment');
          clearTimeout(timeoutId);
          resolve({success: false});
        }
      });
      
      return result;
    } finally {
      // Always release the socket when done
      if (socket) {
        console.log(`[QuicModel] Releasing credential socket ${socket.id}`);
        await this.releaseDiscoverySocket(socketUserId, true);
      }
    }
  }
} 