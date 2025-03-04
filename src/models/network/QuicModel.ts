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

// Enable debug logging for QUIC transport
Debug.enable('one:quic:transport,one:quic:model');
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
  private _discoveryPort: number = 49497;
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
      if (!this._udpModel.isInitialized()) {
        debug('Initializing UDP Model first');
        await this._udpModel.init();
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
      
      // Emit error event
      const err = error instanceof Error ? error : new Error(`Failed to initialize QUIC transport: ${String(error)}`);
      this.onQuicError.emit(err);
      
      throw err;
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
      const error = new Error('UDP model is required');
      console.error('[QuicModel] ERROR: UDP model is null or undefined during initQuicTransport');
      throw error;
    }
    
    try {
      // Check if transport is already initialized in the core module
      try {
        const existingTransport = getQuicTransport();
        if (existingTransport) {
          debug('Found existing QUIC transport from core module');
          console.log('[QuicModel] Found existing QUIC transport from core module');
          
          // Debug the existing transport properties
          console.log('[QuicModel] Existing transport details:', {
            hasOn: typeof existingTransport.on === 'function',
            hasEmit: typeof existingTransport.emit === 'function',
            type: existingTransport.type,
            methods: Object.keys(existingTransport as unknown as object).filter(k => 
              typeof (existingTransport as any)[k] === 'function'
            )
          });
          
          // Verify that the transport has the required EventEmitter methods
          if (typeof existingTransport.on === 'function' && 
              typeof existingTransport.emit === 'function') {
            this._quicTransport = existingTransport;
            
            // Register handlers on the existing transport
            this._registerQuicTransportHandlers(this._quicTransport);
            
            debug('Using existing QUIC transport');
            console.log('[QuicModel] Using existing QUIC transport');
            return;
          } else {
            debug('Existing transport does not support EventEmitter methods, creating our own');
            console.log('[QuicModel] Existing transport does not support EventEmitter methods, creating our own');
          }
        }
      } catch (e) {
        // Error getting existing transport, proceed with initialization
        debug('No existing transport found, proceeding with initialization: %o', e);
        console.log('[QuicModel] No existing transport found, proceeding with initialization:', e);
      }
      
      // Create our own transport implementation with proper EventEmitter methods
      const emitter = new EventEmitter();
      const transport = {
        // Basic event methods
        on: (event: string, listener: (...args: any[]) => void) => emitter.on(event, listener),
        once: (event: string, listener: (...args: any[]) => void) => emitter.once(event, listener),
        off: (event: string, listener: (...args: any[]) => void) => emitter.off(event, listener),
        emit: (event: string, ...args: any[]) => emitter.emit(event, ...args),
        
        // Required QuicTransport properties
        type: 'fallback',
        listen: () => Promise.resolve(true),
        createStream: () => ({}),
        close: () => Promise.resolve(),
        isConnected: () => false,
        connect: () => Promise.resolve(true),
        disconnect: () => Promise.resolve(true),
        
        // Mark as a fallback implementation
        _isFallbackImplementation: true
      };
      
      // Register our custom transport implementation
      setPlatformForQt(transport as unknown as QuicTransport);
      
      // Get the QUIC transport instance
      this._quicTransport = getQuicTransport();
      
      // Ensure we have a valid transport
      if (!this._quicTransport) {
        throw new Error('Failed to initialize QUIC transport');
      }
      
      // Register handlers on the new transport
      this._registerQuicTransportHandlers(this._quicTransport);
      
      debug('QUIC transport initialized successfully');
    } catch (error) {
      debug('Failed to initialize QUIC transport: %o', error);
      throw new Error(`Failed to initialize QUIC transport: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Register event handlers for the QUIC transport
   */
  private _registerQuicTransportHandlers(transport: QuicTransport): void {
    // Register error handler for the QUIC transport
    transport.on('error', (error: Error) => {
      debug('QUIC transport error: %o', error);
      this.onQuicError.emit(error);
    });
    
    // Register packet handler for debugging
    transport.on('packet:received', (data: Uint8Array) => {
      this._messageCount++;
      this._lastMessageTime = Date.now();
      
      // Convert to Buffer for compatibility with older code
      const buffer = Buffer.from(data);
      
      // Process the message to check if it's a binary chunk
      this._handleUdpMessage(buffer, {
        address: 'unknown', // Will be populated by native layer
        port: 0,            // Will be populated by native layer
        family: 'IPv4',
        size: buffer.length
      });
    });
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
   */
  public async createUdpSocket(options: UdpSocketOptions = {}): Promise<UdpSocket> {
    if (!this._udpModel) {
      throw new Error('UDP model not initialized');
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
   * Get the discovery socket
   * 
   * This method returns the existing discovery socket or creates a new one.
   * Socket creation is centralized through this method to prevent duplicates.
   */
  public async getDiscoverySocket(port?: number): Promise<UdpSocket> {
    debug('getDiscoverySocket called');
    console.log('[QuicModel] getDiscoverySocket called with port:', port);
    
    // Use a lock to prevent multiple parallel socket creation attempts
    if (this._gettingDiscoverySocket) {
      console.log('[QuicModel] Another getDiscoverySocket operation is in progress, waiting...');
      await new Promise(resolve => setTimeout(resolve, 100));
      return this.getDiscoverySocket(port);
    }
    
    this._gettingDiscoverySocket = true;
    
    try {
      // Check for valid existing socket first
      if (this._discoverySocket) {
        try {
          // Verify socket is still valid
          const address = await this._discoverySocket.address();
          debug('Using existing discovery socket with address %o', address);
          console.log('[QuicModel] Using existing discovery socket with address:', address);
          this._gettingDiscoverySocket = false;
          return this._discoverySocket;
        } catch (error) {
          // Socket is no longer valid
          debug('Existing discovery socket is invalid, will create a new one: %o', error);
          console.log('[QuicModel] Existing discovery socket is invalid, creating a new one:', error);
          this._discoverySocket = null;
        }
      }
      
      // Initialize UDP model if needed
      if (!this._udpModel || !this._udpModel.isInitialized()) {
        debug('Ensuring UdpModel is initialized');
        console.log('[QuicModel] Ensuring UdpModel is initialized');
        await UdpModel.ensureInitialized();
        this._udpModel = UdpModel.getInstance();
        
        if (!this._udpModel || !this._udpModel.isInitialized()) {
          const error = new Error('Failed to initialize UdpModel');
          console.error('[QuicModel] Failed to initialize UdpModel');
          this._gettingDiscoverySocket = false;
          throw error;
        }
      }
      
      // Create the socket with proper error handling
      try {
        console.log('[QuicModel] Creating new discovery socket');
        const discoveryPort = typeof port === 'number' ? port : this._discoveryPort;
        
        if (typeof discoveryPort !== 'number' || discoveryPort <= 0) {
          const error = new Error(`Invalid discovery port: ${discoveryPort}`);
          console.error('[QuicModel] Invalid discovery port:', discoveryPort);
          this._gettingDiscoverySocket = false;
          throw error;
        }
        
        const socket = await this.createDiscoverySocket(discoveryPort);
        
        if (!socket) {
          const error = new Error('Failed to create discovery socket: returned null');
          console.error('[QuicModel] Error creating discovery socket:', error);
          this._gettingDiscoverySocket = false;
          throw error;
        }
        
        // Store the socket
        this._discoverySocket = socket;
        console.log('[QuicModel] Discovery socket created and stored successfully');
        
        // Notify listeners that the discovery socket was recreated
        this.onDiscoverySocketRecreated.emit();
        
        this._gettingDiscoverySocket = false;
        return socket;
      } catch (error) {
        console.error('[QuicModel] Error in getDiscoverySocket:', error);
        this._gettingDiscoverySocket = false;
        throw error;
      }
    } catch (error) {
      this._gettingDiscoverySocket = false;
      console.error('[QuicModel] Error in getDiscoverySocket:', error);
      throw error;
    }
  }
  
  /**
   * Create a discovery socket
   * 
   * This method creates a UDP socket for device discovery.
   * It is only called by getDiscoverySocket to prevent duplicate sockets.
   */
  private async createDiscoverySocket(port: number): Promise<UdpSocket> {
    debug('Creating discovery socket on port %d', port);
    console.log('[QuicModel] Creating discovery socket on port:', port);
    
    if (!this._udpModel) {
      const error = new Error('UDP model not initialized');
      console.error('[QuicModel] UDP model not initialized when creating discovery socket');
      throw error;
    }
    
    if (!this._udpModel.isInitialized()) {
      const error = new Error('UDP model not fully initialized');
      console.error('[QuicModel] UDP model not fully initialized when creating discovery socket');
      throw error;
    }
    
    try {
      // Create a UDP socket with broadcast enabled
      console.log('[QuicModel] Creating UDP socket with broadcast enabled');
      
      const socketOptions: UdpSocketOptions = {
        type: 'udp4',
        reuseAddr: true,
        broadcast: true,
        debug: true,
        debugLabel: 'discovery'
      };
      
      console.log('[QuicModel] Socket options:', socketOptions);
      const socket = await this._udpModel.createSocket(socketOptions);
      
      // Verify socket was created successfully
      if (!socket) {
        const error = new Error('UDP model returned null socket');
        console.error('[QuicModel] UDP model returned null socket');
        throw error;
      }
      
      // Bind the socket to the specified port
      console.log('[QuicModel] Binding discovery socket to port:', port);
      await socket.bind(port);
      console.log('[QuicModel] Socket bound successfully to port:', port);
      
      // Enable broadcast mode
      await socket.setBroadcast(true);
      console.log('[QuicModel] Broadcast mode enabled on socket');
      
      // Verify socket is working by getting its address
      const address = await socket.address();
      console.log('[QuicModel] Socket address after binding:', address);
      
      return socket;
    } catch (error) {
      console.error('[QuicModel] Error creating discovery socket:', error);
      throw new Error(`Failed to create discovery socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Shut down QUIC transport
   * 
   * This method shuts down QUIC transport and cleans up resources.
   */
  public async shutdown(): Promise<void> {
    if (!this._initialized) {
      debug('Not initialized, nothing to shut down');
      return;
    }
    
    debug('Shutting down QUIC transport');
    
    try {
      // Close the discovery socket if it exists
      if (this._discoverySocket) {
        try {
          await this._discoverySocket.close();
        } catch (error) {
          debug('Error closing discovery socket: %o', error);
          // Don't throw here to allow continued cleanup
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
   * Ensure the singleton instance is initialized
   * This can be called from anywhere to make sure QUIC transport exists
   */
  public static async ensureInitialized(options?: QuicTransportOptions): Promise<QuicModel> {
    const instance = QuicModel.getInstance();
    
    // Check if already initialized
    if (instance._initialized) {
      debug('Already initialized, returning instance');
      return instance;
    }
    
    // Check if already initializing
    if (instance._initializing) {
      debug('Initialization in progress, waiting...');
      
      // Wait for initialization to complete or timeout after 10 seconds
      await new Promise<void>((resolve) => {
        // Set a timeout in case initialization takes too long
        const timeout = setTimeout(() => {
          debug('ensureInitialized: Waited too long for initialization to complete');
          resolve();
        }, 10000);
        
        // Create a visibility check interval
        const checkInterval = setInterval(() => {
          if (!instance._initializing) {
            clearInterval(checkInterval);
            clearTimeout(timeout);
            resolve();
          }
        }, 100);
        
        // Clean up interval when timeout happens
        setTimeout(() => {
          clearInterval(checkInterval);
        }, 10100);
      });
      
      return instance;
    }
    
    // Not initialized or initializing, so initialize
    try {
      await instance.init(options);
    } catch (error) {
      debug('ensureInitialized: Initialization failed: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to initialize QUIC transport: ${String(error)}`);
      instance.onQuicError.emit(err);
      // Continue and return the instance even if initialization failed
      // This prevents repeated initialization attempts
    }
    
    return instance;
  }
  
  /**
   * Test the QUIC transport
   * 
   * This method tests the QUIC transport by sending a test message.
   */
  public async testTransport(): Promise<boolean> {
    if (!this._initialized) {
      throw new Error('QUIC transport not initialized');
    }
    
    try {
      // Create a test connection
      const connection = await this._quicTransport!.connect({
        host: '127.0.0.1',
        port: 12345
      });
      
      // Create a test stream
      const stream = await this._quicTransport!.createStream(connection);
      
      // Send a test message
      await stream.write(new Uint8Array([1, 2, 3, 4]));
      
      // Close the stream
      await stream.close();
      
      return true;
    } catch (error) {
      debug('Transport test failed: %o', error);
      return false;
    }
  }
  
  /**
   * Handles incoming UDP messages, detecting and processing chunked binary data
   * This method is called internally by the UDP handler
   */
  private _handleUdpMessage(msg: Buffer, rinfo: UdpRemoteInfo): void {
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
        await UdpModel.ensureInitialized();
        this._udpModel = UdpModel.getInstance();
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
} 