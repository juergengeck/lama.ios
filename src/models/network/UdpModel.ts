/**
 * UdpModel - Provides UDP socket functionality for React Native
 * 
 * This model wraps the native UDPModule to provide a TypeScript interface
 * for working with UDP sockets in a cross-platform way.
 */

import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import { EventEmitter } from 'events';
import Debug from 'debug';

// Enable debug logging
const debug = Debug('one:udp:model');

// Socket options interface
export interface UdpSocketOptions {
  type: 'udp4' | 'udp6';
  reuseAddr?: boolean;
  reusePort?: boolean;
  broadcast?: boolean;
}

// Socket binding options interface
export interface UdpBindOptions {
  address?: string;
  port: number;
}

// Remote socket information
export interface UdpRemoteInfo {
  address: string;
  port: number;
  family: string;
  size?: number;
}

// UDP Socket interface
export interface UdpSocket extends EventEmitter {
  id: number | string;
  
  // Socket operations
  bind(port: number, address?: string): Promise<void>;
  close(): Promise<void>;
  send(data: Uint8Array | string, port: number, address: string): Promise<void>;
  
  // Socket options
  setBroadcast(flag: boolean): Promise<void>;
  setReuseAddr(flag: boolean): Promise<void>;
  setReusePort?(flag: boolean): Promise<void>; // Optional for platforms that don't support it
  
  // Multicast operations - optional because not all platforms implement these
  addMembership?(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  dropMembership?(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  setMulticastTTL?(ttl: number): Promise<void>;
  setMulticastLoopback?(flag: boolean): Promise<void>;
  
  // Socket information
  address(): { address: string; port: number; family: string } | null;
}

/**
 * UdpModel provides functionality for UDP socket operations
 * 
 * This is a singleton class that wraps the native UDPModule
 * to provide UDP functionality for React Native applications.
 */
export class UdpModel {
  private static instance: UdpModel;
  private initialized: boolean = false;
  private socketCounter: number = 0;
  private sockets: Map<number | string, UdpSocket> = new Map();
  private nativeModule: any;
  private eventEmitter: NativeEventEmitter | null = null;
  
  /**
   * Get the UdpModel singleton instance
   */
  public static getInstance(): UdpModel {
    if (!UdpModel.instance) {
      UdpModel.instance = new UdpModel();
    }
    return UdpModel.instance;
  }
  
  /**
   * Private constructor to enforce singleton pattern
   */
  private constructor() {
    debug('Creating UdpModel instance');
    this.nativeModule = NativeModules.UDPModule;
    
    if (this.nativeModule) {
      // Set up event emitter if native module is available
      try {
        this.eventEmitter = new NativeEventEmitter(this.nativeModule);
        debug('NativeEventEmitter for UDPModule created');
      } catch (error) {
        debug('Error creating NativeEventEmitter: %o', error);
        console.error('[UdpModel] Error creating NativeEventEmitter:', error);
  }
    } else {
      debug('UDPModule native module not found');
      console.warn('[UdpModel] UDPModule native module not found. UDP functionality will not be available.');
    }
  }
  
  /**
   * Initialize the UDP model
   */
  public async init(): Promise<boolean> {
    debug('Initializing UdpModel');
    
    try {
      if (this.initialized) {
        debug('UdpModel already initialized');
      return true;
    }
    
      // Check if the native module is available
      if (!this.nativeModule) {
        throw new Error('UDPModule native module not found');
      }
      
      // Initialize the native module if it has an init method
      if (typeof this.nativeModule.init === 'function') {
        await this.nativeModule.init();
        debug('Native UDPModule initialized');
      }
      
      this.initialized = true;
      debug('UdpModel initialization complete');
      return true;
    } catch (error) {
      debug('Error initializing UdpModel: %o', error);
      console.error('[UdpModel] Initialization error:', error);
      return false;
    }
  }
  
  /**
   * Check if the UDP model is initialized
   */
  public isInitialized(): boolean {
    return this.initialized;
  }
  
  /**
   * Create a new UDP socket
   */
  public async createSocket(options: UdpSocketOptions): Promise<UdpSocket> {
    debug('Creating UDP socket with options: %o', options);
    
    if (!this.initialized) {
      await this.init();
    }
    
    if (!this.nativeModule) {
      throw new Error('UDPModule native module not found');
    }
    
    try {
      // Create socket in native module
      const socketId = await this.nativeModule.create(options);
      debug(`Socket created with ID: ${socketId}`);
      
      // Create socket wrapper
      const socket = this.createSocketWrapper(socketId, options);
      
      // Store socket in map
      this.sockets.set(socketId, socket);
      
      return socket;
    } catch (error) {
      debug('Error creating socket: %o', error);
      throw new Error(`Failed to create UDP socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Create a socket wrapper object
   */
  private createSocketWrapper(socketId: number | string, options: UdpSocketOptions): UdpSocket {
    debug(`Creating socket wrapper for socket ID: ${socketId}`);
        
    // Socket state
    let addressInfo: { address: string; port: number; family: string } | null = null;
    
    // Create event emitter for the socket
    const socketEmitter = new EventEmitter();
    
    // Listen for message events from the native module
    if (this.eventEmitter) {
      this.eventEmitter.addListener('message', (event) => {
        if (event && event.socketId === socketId && event.data) {
          try {
            // Convert data from base64 if needed
            let data: Uint8Array;
            if (typeof event.data === 'string') {
              data = Buffer.from(event.data, 'base64');
          } else {
              data = event.data as Uint8Array;
        }
            
            // Emit message event with data and remote info
            const remoteInfo: UdpRemoteInfo = {
              address: event.address || '0.0.0.0',
              port: event.port || 0,
              family: event.family || 'IPv4',
              size: data.length
            };
            
            socketEmitter.emit('message', data, remoteInfo);
      } catch (error) {
            debug(`Error processing message for socket ${socketId}: %o`, error);
          }
      }
    });
    
      // Listen for error events
      this.eventEmitter.addListener('error', (event) => {
        if (event && event.socketId === socketId) {
          socketEmitter.emit('error', new Error(event.message || 'Unknown UDP socket error'));
      }
    });
    
      // Listen for close events
      this.eventEmitter.addListener('close', (event) => {
        if (event && event.socketId === socketId) {
          socketEmitter.emit('close');
          // Clean up listeners when socket is closed
          this.sockets.delete(socketId);
        }
      });
  }
  
    // Create the socket wrapper object
    const socket: UdpSocket = Object.assign(socketEmitter, {
      id: socketId,
      
      // Bind to a port and address
      bind: async (port: number, address?: string): Promise<void> => {
        debug(`Binding socket ${socketId} to ${address || '0.0.0.0'}:${port}`);
        
        try {
          await this.nativeModule.bind(socketId, port, address || '0.0.0.0');
          
          // Update address info after binding
          addressInfo = {
            address: address || '0.0.0.0',
            port,
            family: options.type === 'udp6' ? 'IPv6' : 'IPv4'
          };
          
          debug(`Socket ${socketId} bound to ${address || '0.0.0.0'}:${port}`);
    } catch (error) {
          debug(`Error binding socket ${socketId}: %o`, error);
          throw new Error(`Failed to bind UDP socket: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
        
      // Close the socket
      close: async (): Promise<void> => {
        debug(`Closing socket ${socketId}`);
        
        try {
          await this.nativeModule.close(socketId);
          this.sockets.delete(socketId);
          debug(`Socket ${socketId} closed`);
        } catch (error) {
          debug(`Error closing socket ${socketId}: %o`, error);
          throw new Error(`Failed to close UDP socket: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Send data to a remote address
      send: async (data: Uint8Array | string, port: number, address: string): Promise<void> => {
        debug(`Sending data to ${address}:${port} from socket ${socketId}`);
        
        try {
          // Convert data to base64 string if needed
          let base64Data: string;
          
          if (typeof data === 'string') {
            base64Data = Buffer.from(data).toString('base64');
          } else {
            base64Data = Buffer.from(data).toString('base64');
      }
      
          await this.nativeModule.send(socketId, base64Data, port, address);
          debug(`Data sent to ${address}:${port} from socket ${socketId}`);
    } catch (error) {
          debug(`Error sending data from socket ${socketId}: %o`, error);
          throw new Error(`Failed to send UDP data: ${error instanceof Error ? error.message : String(error)}`);
    }
      },
      
      // Set broadcast flag
      setBroadcast: async (flag: boolean): Promise<void> => {
        debug(`Setting broadcast flag to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setBroadcast(socketId, flag);
          debug(`Broadcast flag set to ${flag} for socket ${socketId}`);
    } catch (error) {
          debug(`Error setting broadcast flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set broadcast flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Set address reuse flag
      setReuseAddr: async (flag: boolean): Promise<void> => {
        debug(`Setting address reuse flag to ${flag} for socket ${socketId}`);
        
        try {
          if (typeof this.nativeModule.setReuseAddr === 'function') {
            await this.nativeModule.setReuseAddr(socketId, flag);
            debug(`Address reuse flag set to ${flag} for socket ${socketId}`);
      } else {
            debug(`setReuseAddr not supported on this platform`);
      }
    } catch (error) {
          debug(`Error setting address reuse flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set address reuse flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Get socket address info
      address: (): { address: string; port: number; family: string } | null => {
        return addressInfo;
      }
    });
      
    // Add port reuse method if supported on the platform
    if (Platform.OS === 'ios' && typeof this.nativeModule.setReusePort === 'function') {
      (socket as any).setReusePort = async (flag: boolean): Promise<void> => {
        debug(`Setting port reuse flag to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setReusePort(socketId, flag);
          debug(`Port reuse flag set to ${flag} for socket ${socketId}`);
    } catch (error) {
          debug(`Error setting port reuse flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set port reuse flag: ${error instanceof Error ? error.message : String(error)}`);
    }
      };
    }
    
    // Add multicast support if available in the native module
    if (typeof this.nativeModule.addMembership === 'function') {
      (socket as any).addMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Adding socket ${socketId} to multicast group ${multicastAddress}`);
    
    try {
          await this.nativeModule.addMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} added to multicast group ${multicastAddress}`);
    } catch (error) {
          debug(`Error adding socket ${socketId} to multicast group: %o`, error);
          throw new Error(`Failed to add to multicast group: ${error instanceof Error ? error.message : String(error)}`);
    }
      };
  }

    if (typeof this.nativeModule.dropMembership === 'function') {
      (socket as any).dropMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Removing socket ${socketId} from multicast group ${multicastAddress}`);
        
        try {
          await this.nativeModule.dropMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} removed from multicast group ${multicastAddress}`);
        } catch (error) {
          debug(`Error removing socket ${socketId} from multicast group: %o`, error);
          throw new Error(`Failed to drop from multicast group: ${error instanceof Error ? error.message : String(error)}`);
      }
      };
    }
    
    if (typeof this.nativeModule.setMulticastTTL === 'function') {
      (socket as any).setMulticastTTL = async (ttl: number): Promise<void> => {
        debug(`Setting multicast TTL to ${ttl} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setMulticastTTL(socketId, ttl);
          debug(`Multicast TTL set to ${ttl} for socket ${socketId}`);
    } catch (error) {
          debug(`Error setting multicast TTL for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set multicast TTL: ${error instanceof Error ? error.message : String(error)}`);
      }
      };
    }
    
    if (typeof this.nativeModule.setMulticastLoopback === 'function') {
      (socket as any).setMulticastLoopback = async (flag: boolean): Promise<void> => {
        debug(`Setting multicast loopback to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setMulticastLoopback(socketId, flag);
          debug(`Multicast loopback set to ${flag} for socket ${socketId}`);
    } catch (error) {
          debug(`Error setting multicast loopback for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set multicast loopback: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
      }
    
    return socket;
  }

  /**
   * Get a socket by ID
   */
  public getSocket(socketId: number | string): UdpSocket | undefined {
    return this.sockets.get(socketId);
  }

  /**
   * Shutdown the UDP model
   * Closes all open sockets and releases resources
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down UdpModel');
    
    try {
      // Close all open sockets
      const socketIds = Array.from(this.sockets.keys());
      
      for (const socketId of socketIds) {
    try {
          const socket = this.sockets.get(socketId);
          if (socket) {
            await socket.close();
          }
    } catch (error) {
          debug(`Error closing socket ${socketId} during shutdown: %o`, error);
        }
    }
    
      // Clear socket map
      this.sockets.clear();
    
      // Reset initialized flag
      this.initialized = false;
      
      debug('UdpModel shutdown complete');
    } catch (error) {
      debug('Error during UdpModel shutdown: %o', error);
      console.error('[UdpModel] Shutdown error:', error);
      throw error;
    }
  }

  /**
   * Get the count of active sockets
   */
  public getSocketCount(): number {
    return this.sockets.size;
        }
}

// Export singleton instance accessor
export default UdpModel.getInstance; 