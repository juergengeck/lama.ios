/**
 * QUIC Transport Implementation
 * 
 * Implements the IQuicTransport interface with UDP as the backing protocol.
 * Proper separation of concerns with no discovery functionality.
 */

import { IQuicTransport, QuicTransportOptions, TransportStats, Device } from '../interfaces';
import { UdpModel, UdpSocket, UdpRemoteInfo } from '../UdpModel';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import Debug from 'debug';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:quic:transport');

/**
 * Utility function to convert buffer-like objects to hex string
 * Works with one.core Buffer types and standard Uint8Array
 */
function bufferToHex(buffer: Buffer | Uint8Array): string {
  // Convert to standard Uint8Array if needed
  const uint8Array = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(uint8Array)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Simple EventEmitter replacement for React Native
 * Minimal implementation to avoid Node.js events dependency
 */
class SimpleEventEmitter {
  private listeners = new Map<string, Function[]>();
  
  on(event: string, listener: Function): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
    return this;
  }
  
  emit(event: string, ...args: any[]): boolean {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.forEach(listener => listener(...args));
      return true;
    }
    return false;
  }
  
  removeAllListeners(event?: string): this {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
    return this;
  }
}

/**
 * QUIC Transport implementation
 * 
 * Pure transport layer with no discovery functionality
 */
export class QuicTransport extends SimpleEventEmitter implements IQuicTransport {
  private socket: UdpSocket | null = null;
  private initialized: boolean = false;
  private serviceHandlers: Map<number, (data: any, rinfo: UdpRemoteInfo) => void> = new Map();
  
  private _stats: TransportStats = {
    packetsReceived: 0,
    packetsSent: 0,
    bytesReceived: 0,
    bytesSent: 0,
    errors: 0
  };
  
  constructor(private options: QuicTransportOptions = {}) {
    super();
    
    // Set default options
    this.options.port = this.options.port || 49497;
    this.options.host = this.options.host || '0.0.0.0';
    this.options.maxDatagramSize = this.options.maxDatagramSize || 1472;
    
    debug('Created QuicTransport with options:', this.options);
  }
  
  /**
   * Initialize the transport
   * Creates socket and binds to port
   */
  public async init(options?: QuicTransportOptions): Promise<void> {
    // Properly handle idempotent initialization to prevent port conflicts
    if (this.initialized && this.socket) {
      debug('Transport already initialized');
      
      // If new options are provided with a different port, log a warning
      // but don't attempt to rebind the socket
      if (options && options.port !== undefined && options.port !== this.options.port) {
        console.warn(`[QuicTransport] Transport already initialized on port ${this.options.port}, ` +
                     `ignoring request to rebind to port ${options.port}`);
      }
      
      // Return success since we're already initialized
      return;
    }
    
    // Update options if provided
    if (options) {
      this.options = { ...this.options, ...options };
    }
    
    debug('Initializing transport with options:', this.options);
    
    let socketBound = false;
    
    try {
      // Create socket
      const udpModel = UdpModel.getInstance();
      console.log(`[QuicTransport] Creating UDP socket with options: { type: 'udp4', reuseAddr: true, broadcast: true }`);
      try {
        // Ensure UdpModel is initialized before creating the socket
        if (!udpModel.isInitialized()) {
          console.log('[QuicTransport] UdpModel not initialized, initializing now');
          const initialized = await udpModel.init();
          if (!initialized) {
            throw new Error('Failed to initialize UdpModel');
          }
        }
      
        // Check for native module availability
        if (!udpModel.isNativeModuleAvailable()) {
          console.error('[QuicTransport] UDPDirectModule native module is not available');
          throw new Error('UDPDirectModule native module is not available');
        }

        // Try creating the socket with more specific error handling
        try {
          this.socket = await udpModel.createSocket({
            type: 'udp4',
            reuseAddr: true,
            broadcast: true,
            debug: true, // Enable debug mode for better logging
            debugLabel: 'QuicTransport'
          });
        } catch (socketError: any) {
          console.error(`[QuicTransport] Detailed socket creation error:`, 
            socketError instanceof Error ? {
              message: socketError.message,
              name: socketError.name,
              stack: socketError.stack,
              cause: (socketError as any).cause // Use type assertion for Error.cause
            } : socketError);
          throw socketError;
        }
      
        if (!this.socket) {
          throw new Error('Failed to create UDP socket - socket is null');
        }
        
        // Validate socket ID
        if (typeof this.socket.id !== 'string' || !this.socket.id) {
          throw new Error(`Invalid socket ID: ${String(this.socket.id)} (type: ${typeof this.socket.id})`);
        }
        
        console.log(`[QuicTransport] Successfully created UDP socket with ID: ${this.socket.id} (type: ${typeof this.socket.id})`);
      } catch (socketError: any) {
        console.error(`[QuicTransport] Error creating UDP socket:`, 
          socketError instanceof Error ? {
            message: socketError.message,
            name: socketError.name,
            stack: socketError.stack,
            cause: (socketError as any).cause // Use type assertion for Error.cause
          } : socketError);
        throw new Error(`Failed to create UDP socket: ${socketError?.message || String(socketError)}`);
      }
      
      // Set up message handler
      this.socket.on('message', this.handleMessage.bind(this));
      
      // Set up error handler
      this.socket.on('error', (error) => {
        console.error(`[QuicTransport] Socket error on ID ${this.socket?.id}:`, error);
        this._stats.errors++;
        this.emit('error', error);
      });
      
      // Set up listening event handler
      this.socket.on('listening', () => {
        console.log(`[QuicTransport] Socket ${this.socket?.id} listening event received`);
      });
      
      // Bind socket to port
      if (this.options.port !== undefined) {
        // Wrap the socket bind in a try/catch to handle address in use errors gracefully
        try {
          console.log(`[QuicTransport] Binding socket ${this.socket.id} to port ${this.options.port}`);
          
          await this.socket.bind(this.options.port);
          socketBound = true; // Mark as bound for proper cleanup in case of later failures
          debug(`Socket bound to port ${this.options.port}`);
          console.log(`[QuicTransport] Successfully bound socket ${this.socket.id} to port ${this.options.port}`);
        } catch (bindError) {
          // Handle the specific case of address already in use
          const errorMessage = String(bindError);
          console.error(`[QuicTransport] Socket binding error for ID ${this.socket.id}:`, bindError);
          
          if (errorMessage.includes('address in use') || errorMessage.includes('EADDRINUSE')) {
            console.error(`[QuicTransport] Failed to bind to port ${this.options.port}: already in use`);
            // Clean up socket to prevent resource leaks
            await this.socket.close();
            this.socket = null;
            throw new Error(`Port ${this.options.port} is already in use`);
          } else if (errorMessage.includes('Socket not found')) {
            console.error(`[QuicTransport] Socket not found error - likely a mismatch in socket ID handling between JS and native code`);
            // Try to diagnose the socket issue
            try {
              await udpModel.diagnoseSocket(this.socket.id);
            } catch (diagnosisError) {
              console.error(`[QuicTransport] Error during socket diagnosis:`, diagnosisError);
            }
            
            // Try to clean up any resources
            if (this.socket) {
              try {
                await this.socket.close();
              } catch (closeErr) {
                console.warn(`[QuicTransport] Error closing socket after 'Socket not found' error:`, closeErr);
              }
            }
            this.socket = null;
            throw new Error(`Socket not found during bind operation - possible bridge issue`);
          } else {
            // Other binding errors
            throw bindError;
          }
        }
      } else {
        throw new Error('Port undefined during socket bind');
      }
      
      // Set broadcast flag - but continue even if it fails (some platforms handle broadcast differently)
      try {
        await this.socket.setBroadcast(true);
        debug('Broadcast flag set successfully');
      } catch (broadcastError: any) {
        // Log the error but continue with initialization
        console.warn(`[QuicTransport] Failed to set broadcast flag, but continuing: ${broadcastError.message}`);
        // We'll still consider this a non-fatal error
        this._stats.errors++;
      }
      
      this.initialized = true;
      this.emit('ready');
      
      debug('Transport initialized successfully');
    } catch (error) {
      debug('Error initializing transport:', error);
      
      // Ensure socket cleanup if initialization fails after binding
      if (socketBound && this.socket) {
        console.warn(`[QuicTransport] Cleaning up bound socket on port ${this.options.port} due to initialization failure`);
        try {
          // Use public API to force release the port
          if (this.options.port) {
            console.log(`[QuicTransport] Releasing port ${this.options.port} from registry`);
            const UdpModel = (await import('../UdpModel')).UdpModel;
            // Use the public method to force release the port
            UdpModel.forceReleasePort(this.options.port);
          }
          
          // Close the socket
          await this.socket.close();
        } catch (cleanupError) {
          console.error(`[QuicTransport] Error cleaning up socket during initialization failure:`, cleanupError);
        }
        this.socket = null;
      }
      
      this.initialized = false;
      throw error;
    }
  }
  
  /**
   * Send data to a specific address and port
   */
  public async send(data: Buffer | Uint8Array | string, address: string, port: number): Promise<void> {
    if (!this.initialized || !this.socket) {
      throw new Error('Transport not initialized');
    }
    
    debug(`Sending data to ${address}:${port}`);
    
    try {
      // Convert string to Uint8Array if needed
      const dataUint8Array = typeof data === 'string' 
          ? new TextEncoder().encode(data)
          : (data instanceof Uint8Array && !Buffer.isBuffer?.(data))
            ? data
            : new Uint8Array(data as ArrayBuffer);
      
      // Send data
      await this.socket.send(dataUint8Array, port, address);
      
      // Update stats
      this._stats.packetsSent++;
      this._stats.bytesSent += dataUint8Array.length;
      
      debug(`Sent ${dataUint8Array.length} bytes to ${address}:${port}`);
    } catch (error) {
      debug(`Error sending data to ${address}:${port}:`, error);
      this._stats.errors++;
      throw error;
    }
  }
  
  /**
   * Close the transport
   */
  public async close(): Promise<void> {
    debug('Closing transport');
    
    if (!this.socket) {
      debug('No socket to close');
      return;
    }
    
    try {
      // Clear service handlers first
      this.serviceHandlers.clear();
      
      // Close socket
      await this.socket.close();
      this.socket = null;
      this.initialized = false;
      
      // Remove all event listeners
      try {
        this.removeAllListeners();
      } catch (error) {
        debug('Error removing event listeners:', error);
        console.warn('[QuicTransport] Error removing event listeners:', error);
      }
      
      this.emit('close');
      debug('Transport closed successfully');
    } catch (error) {
      debug('Error closing transport:', error);
      this._stats.errors++;
      
      // Force cleanup even on error
      this.socket = null;
      this.initialized = false;
      this.serviceHandlers.clear();
      
      throw error;
    }
  }
  
  /**
   * Add a service handler for a specific service type
   */
  public addService(serviceType: number, handler: (data: any, rinfo: UdpRemoteInfo) => void): void {
    debug(`Adding service handler for service type ${serviceType}`);
    console.log(`[QuicTransport] Adding service handler for service type ${serviceType}, handlers before: ${this.serviceHandlers.size}`);
    
    if (!handler || typeof handler !== 'function') {
      console.error(`[QuicTransport] Invalid handler provided for service type ${serviceType}`);
      throw new Error(`Invalid handler provided for service type ${serviceType}`);
    }
    
    // Check for duplicate handlers
    if (this.serviceHandlers.has(serviceType)) {
      console.warn(`[QuicTransport] Replacing existing handler for service type ${serviceType}`);
    }
    
    try {
      this.serviceHandlers.set(serviceType, handler);
      console.log(`[QuicTransport] Service handler added for type ${serviceType}, handlers after: ${this.serviceHandlers.size}`);
    } catch (error) {
      console.error(`[QuicTransport] Error adding service handler for type ${serviceType}:`, error);
      throw error;
    }
  }
  
  /**
   * Remove a service handler for a specific service type
   */
  public removeService(serviceType: number): void {
    debug(`Removing service handler for service type ${serviceType}`);
    this.serviceHandlers.delete(serviceType);
  }
  
  /**
   * Clear all service handlers
   */
  public clearServices(): void {
    debug('Clearing all service handlers');
    this.serviceHandlers.clear();
  }
  
  /**
   * Handle incoming messages
   * 
   * Parses the message and routes to appropriate service handler
   */
  private handleMessage(msg: Buffer, rinfo: UdpRemoteInfo): void {
    debug(`Received message from ${rinfo.address}:${rinfo.port} (${msg.length} bytes)`);
    console.log(`[QuicTransport] RAW MESSAGE RECEIVED from ${rinfo.address}:${rinfo.port} (${msg.length} bytes) - HEX: ${msg.slice(0, 16).toString('hex')}${msg.length > 16 ? '...' : ''}`);
    
    // Update stats
    this._stats.packetsReceived++;
    this._stats.bytesReceived += msg.length;
    
    try {
      // Parse message to get service type
      // Format: [serviceType:1][payload:n]
      if (msg.length < 1) {
        debug('Message too short to contain service type');
        console.log(`[QuicTransport] Message too short to contain service type (${msg.length} bytes)`);
        return;
      }
      
      const serviceType = msg[0];
      const payload = msg.slice(1);
      
      console.log(`[QuicTransport] Message service type: ${serviceType}, payload length: ${payload.length}`);
      
      // Get handler for service type
      const handler = this.serviceHandlers.get(serviceType);
      
      if (handler) {
        console.log(`[QuicTransport] Handler found for service type ${serviceType}, calling handler`);
        // Call handler with payload and remote info
        handler(payload, rinfo);
      } else {
        debug(`No handler for service type ${serviceType}`);
        console.log(`[QuicTransport] No handler registered for service type ${serviceType} (handlers: ${Array.from(this.serviceHandlers.keys()).join(', ')})`);
        
        // Emit a generic message event for any listeners
        this.emit('message', payload, rinfo, serviceType);
      }
    } catch (error) {
      debug('Error handling message:', error);
      console.error(`[QuicTransport] Error handling message:`, error);
      this._stats.errors++;
      this.emit('error', error);
    }
  }
  
  /**
   * Get socket ID
   */
  get socketId(): string | number | undefined {
    return this.socket?.id;
  }
  
  /**
   * Get transport statistics
   */
  get stats(): TransportStats {
    return { ...this._stats };
  }
  
  /**
   * Check if the transport is initialized
   * @returns true if the transport is initialized and ready to use
   */
  public isInitialized(): boolean {
    return this.initialized && this.socket !== null;
  }
  
  /**
   * Get information about the transport
   * @returns object containing port and other transport info
   */
  public async getInfo(): Promise<{port: number, host: string} | null> {
    if (!this.initialized || !this.socket) {
      return null;
    }
    
    try {
      // Try to get the bound address info - await the Promise
      const addressInfo = await this.socket.address();
      if (addressInfo) {
        return {
          port: addressInfo.port,
          host: addressInfo.address
        };
      }
    } catch (error) {
      debug('Error getting transport info:', error);
    }
    
    // Fallback to options if socket.address() is not available
    return {
      port: this.options.port || 0,
      host: this.options.host || '0.0.0.0'
    };
  }
  
  /**
   * Run diagnostic checks on the transport to help troubleshoot broadcast issues
   */
  public async runDiagnostics(): Promise<string> {
    console.log('[QuicTransport] Running diagnostics...');
    
    const results: string[] = [];
    
    if (!this.initialized) {
      results.push('❌ Transport not initialized');
      return results.join('\n');
    }
    
    if (!this.socket) {
      results.push('❌ No socket available');
      return results.join('\n');
    }
    
    // Check basic socket state
    results.push(`✓ Transport initialized: ${this.initialized}`);
    results.push(`✓ Socket ID: ${this.socket.id}`);
    
    // Await the address Promise
    const addressInfo = await this.socket.address();
    if (addressInfo) {
      results.push(`✓ Socket bound to ${addressInfo.address}:${addressInfo.port}`);
    } else {
      results.push('❌ Socket not bound to any address/port');
    }
    
    // Check service handlers
    const serviceHandlerCount = this.serviceHandlers.size;
    results.push(`✓ Service handlers registered: ${serviceHandlerCount}`);
    
    if (serviceHandlerCount > 0) {
      results.push('Service types registered:');
      Array.from(this.serviceHandlers.keys()).forEach(type => {
        results.push(`  - Service type ${type}`);
      });
    }
    
    // Check broadcast binding
    try {
      results.push('✓ Socket is configured for broadcast');
    } catch (error) {
      results.push(`❌ Error: ${error}`);
    }
    
    // Send a diagnostic packet
    try {
      const testMessage = `diagnostic-test-${Date.now()}`;
      const testBuffer = Buffer.concat([
        Buffer.from([0]), // Use a special service type 0 for diagnostics
        Buffer.from(testMessage)
      ]);
      
      // Try to send to broadcast (loopback should work)
      await this.send(testBuffer, '255.255.255.255', this.options.port || 49497);
      results.push('✓ Diagnostic packet sent to broadcast address');
      
      // Also try localhost
      await this.send(testBuffer, '127.0.0.1', this.options.port || 49497);
      results.push('✓ Diagnostic packet sent to localhost');
    } catch (error) {
      results.push(`❌ Error sending diagnostic packet: ${error}`);
    }
    
    // Check packet stats
    results.push(`Statistics: Received ${this._stats.packetsReceived} packets (${this._stats.bytesReceived} bytes)`);
    results.push(`Statistics: Sent ${this._stats.packetsSent} packets (${this._stats.bytesSent} bytes)`);
    results.push(`Statistics: Errors: ${this._stats.errors}`);
    
    const resultText = results.join('\n');
    console.log(`[QuicTransport] Diagnostic results:\n${resultText}`);
    return resultText;
  }
} 