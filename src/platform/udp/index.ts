/**
 * UDPModule implementation for React Native
 * 
 * This module provides a UDP socket implementation using the native UDPModule.
 * It follows the same interface as the one.core UDPModule for compatibility.
 * 
 * Architecture notes:
 * 1. Native implementation:
 *    - iOS: Implemented in ios/UDPModule/UDPModule.mm using Network.framework
 *    - Android: Implemented in android-custom-modules using Java sockets
 * 
 * 2. JavaScript interface:
 *    - Provides a Node.js-like UDP socket interface
 *    - Compatible with one.core's UDPModule interface
 *    - Handles event emission and callback management
 * 
 * 3. Integration with one.core:
 *    - This implementation is primarily for development and testing
 *    - In production, applications should use one.core's UDPModule via the udp-module package
 *    - The udp-module package re-exports one.core's implementation for Expo/RN discoverability
 * 
 * 4. Event handling:
 *    - Uses NativeEventEmitter for native events
 *    - Translates to Node.js-style EventEmitter interface
 *    - Handles binary data conversion between JS and native
 * 
 * Usage:
 * ```
 * import { createSocket } from './udp';
 * const socket = createSocket({ type: 'udp4' });
 * socket.on('message', (msg, rinfo) => {
 *   console.log(`Message from ${rinfo.address}:${rinfo.port}: ${msg}`);
 * });
 * socket.bind(8080);
 * ```
 */

import { NativeModules, NativeEventEmitter } from 'react-native';
import { EventEmitter } from 'events';

// Get the native module
const UDPNative = NativeModules.UDPModule;

// Check if the native module is available
if (!UDPNative) {
  console.warn('UDPModule native module is not available. Make sure it is properly linked.');
}

// Create an event emitter for native events
const nativeEventEmitter = new NativeEventEmitter(UDPNative || {});

/**
 * Information about the remote endpoint
 */
export interface RemoteInfo {
  address: string;
  port: number;
  family: string;
  size: number;
}

/**
 * UDP Socket options
 */
export interface UDPSocketOptions {
  type?: string;
  debug?: boolean;
  debugLabel?: string;
}

/**
 * UDP Socket class
 */
export class UDPSocket extends EventEmitter {
  private socketId: number;
  private type: string;
  private debug: boolean;
  private debugLabel: string;
  private bound: boolean = false;
  private closed: boolean = false;
  private eventListeners: { [key: string]: any } = {};

  /**
   * Create a new UDP socket
   * @param options Configuration options
   */
  constructor(options: UDPSocketOptions = {}) {
    super();
    
    this.type = options.type || 'udp4';
    this.debug = options.debug || false;
    this.debugLabel = options.debugLabel || 'UDPSocket';
    
    if (!UDPNative) {
      throw new Error('UDPModule native module is not available');
    }
    
    // Create the native socket
    this.socketId = UDPNative.create({
      type: this.type,
      debug: this.debug,
      debugLabel: this.debugLabel
    });
    
    // Set up event listeners
    this.setupEventListeners();
  }
  
  /**
   * Set up event listeners for the socket
   */
  private setupEventListeners() {
    // Listen for message events
    this.eventListeners.message = nativeEventEmitter.addListener(
      'udp-message',
      (event) => {
        if (event.socketId !== this.socketId) return;
        
        const { data, host, port } = event;
        
        // Convert data to Buffer or ArrayBuffer
        let buffer: Uint8Array;
        if (typeof data === 'string') {
          // Assume base64 encoded string
          buffer = this.base64ToArrayBuffer(data);
        } else {
          buffer = new Uint8Array(data);
        }
        
        // Emit the message event
        this.emit('message', buffer, {
          address: host,
          port,
          family: this.type === 'udp4' ? 'IPv4' : 'IPv6',
          size: buffer.length
        });
      }
    );
    
    // Listen for error events
    this.eventListeners.error = nativeEventEmitter.addListener(
      'udp-error',
      (event) => {
        if (event.socketId !== this.socketId) return;
        
        this.emit('error', new Error(event.error));
      }
    );
    
    // Listen for listening events
    this.eventListeners.listening = nativeEventEmitter.addListener(
      'udp-listening',
      (event) => {
        if (event.socketId !== this.socketId) return;
        
        this.bound = true;
        this.emit('listening');
      }
    );
    
    // Listen for close events
    this.eventListeners.close = nativeEventEmitter.addListener(
      'udp-close',
      (event) => {
        if (event.socketId !== this.socketId) return;
        
        this.closed = true;
        this.emit('close');
      }
    );
  }
  
  /**
   * Convert base64 string to ArrayBuffer
   */
  private base64ToArrayBuffer(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }
  
  /**
   * Convert ArrayBuffer to base64 string
   */
  private arrayBufferToBase64(buffer: Uint8Array): string {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  
  /**
   * Bind the socket to a port and address
   * @param port Port to bind to
   * @param address Address to bind to (optional)
   * @returns Promise that resolves when the socket is bound
   */
  bind(port: number, address: string = '0.0.0.0'): Promise<void> {
    if (this.closed) {
      return Promise.reject(new Error('Socket is closed'));
    }
    
    if (this.bound) {
      return Promise.reject(new Error('Socket is already bound'));
    }
    
    return UDPNative.bind(this.socketId, address, port);
  }
  
  /**
   * Send data over the socket
   * @param data Data to send (string or Uint8Array)
   * @param port Destination port
   * @param address Destination address
   * @returns Promise that resolves when the data is sent
   */
  send(data: string | Uint8Array, port: number, address: string): Promise<void> {
    if (this.closed) {
      return Promise.reject(new Error('Socket is closed'));
    }
    
    let sendData: any;
    
    if (typeof data === 'string') {
      sendData = data;
    } else if (data instanceof Uint8Array) {
      sendData = this.arrayBufferToBase64(data);
    } else {
      return Promise.reject(new Error('Invalid data type'));
    }
    
    return UDPNative.send(this.socketId, sendData, address, port);
  }
  
  /**
   * Close the socket
   * @returns Promise that resolves when the socket is closed
   */
  close(): Promise<void> {
    if (this.closed) {
      return Promise.resolve();
    }
    
    // Remove all event listeners
    Object.values(this.eventListeners).forEach(listener => {
      listener.remove();
    });
    this.eventListeners = {};
    
    // Close the socket
    this.closed = true;
    return Promise.resolve(UDPNative.close(this.socketId));
  }
  
  /**
   * Add membership to a multicast group
   * @param multicastAddress Multicast group address
   * @param interfaceAddress Interface address (optional)
   * @returns Promise that resolves when membership is added
   */
  addMembership(multicastAddress: string, interfaceAddress?: string): Promise<void> {
    // Not implemented in the native module yet
    return Promise.reject(new Error('Not implemented'));
  }
  
  /**
   * Drop membership from a multicast group
   * @param multicastAddress Multicast group address
   * @param interfaceAddress Interface address (optional)
   * @returns Promise that resolves when membership is dropped
   */
  dropMembership(multicastAddress: string, interfaceAddress?: string): Promise<void> {
    // Not implemented in the native module yet
    return Promise.reject(new Error('Not implemented'));
  }
  
  /**
   * Set broadcast mode
   * @param flag Whether to enable broadcast
   * @returns Promise that resolves when broadcast mode is set
   */
  setBroadcast(flag: boolean): Promise<void> {
    // Not implemented in the native module yet
    return Promise.reject(new Error('Not implemented'));
  }
}

/**
 * Create a new UDP socket
 * @param options Configuration options
 * @returns A new UDPSocket instance
 */
export function createSocket(options: UDPSocketOptions | string = {}): UDPSocket {
  if (typeof options === 'string') {
    options = { type: options };
  }
  
  return new UDPSocket(options);
}

/**
 * Default export for compatibility with react-native-udp
 */
const UDPModule = {
  createSocket,
  Socket: UDPSocket
};

export default UDPModule; 