/**
 * QuicTransport - Local implementation using UdpModel
 * 
 * This provides a simplified transport layer that adapts the local UdpModel
 * to work with the QuicModel interface, avoiding one.core native module dependencies.
 */

import { UdpModel, UdpSocket, UdpRemoteInfo } from '../UdpModel';
import type { IQuicTransport, QuicTransportOptions, TransportStats } from '../interfaces';
import Debug from 'debug';

const debug = Debug('one:quic:transport');

// Simple EventEmitter for React Native compatibility
class EventEmitter {
  private listeners: Map<string, Function[]> = new Map();
  
  emit(event: string, ...args: any[]): boolean {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.forEach(listener => listener(...args));
      return true;
    }
    return false;
  }
  
  on(event: string, listener: Function): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
    return this;
  }
  
  removeListener(event: string, listener: Function): this {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      const index = eventListeners.indexOf(listener);
      if (index > -1) {
        eventListeners.splice(index, 1);
      }
    }
    return this;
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

export class UdpServiceTransport extends EventEmitter implements IQuicTransport {
  private udpModel: UdpModel;
  private socket: UdpSocket | null = null;
  private services: Map<number, Function> = new Map();
  private _initialized = false;
  private options?: QuicTransportOptions;

  private _stats: TransportStats = {
    packetsReceived: 0,
    packetsSent: 0,
    bytesReceived: 0,
    bytesSent: 0,
    errors: 0
  };

  constructor(options?: QuicTransportOptions) {
    super();
    this.options = options;
    this.udpModel = UdpModel.getInstance();
    debug('QuicTransport created with options:', options);
  }

  async init(options?: QuicTransportOptions): Promise<void> {
    if (this._initialized) {
      debug('QuicTransport already initialized');
      return;
    }

    try {
      // Merge options
      this.options = { ...this.options, ...options };
      
      // Initialize UDP model first
      if (!this.udpModel.isInitialized()) {
        debug('Initializing UdpModel...');
        await this.udpModel.init();
      }

      // Create UDP socket
      debug('Creating UDP socket...');
      this.socket = await this.udpModel.createSocket({
        type: 'udp4',
        debugLabel: 'QuicTransport'
      });

      // Set up message handler
      this.socket.on('message', (data: Buffer, rinfo: UdpRemoteInfo) => {
        this.handleMessage(data, rinfo);
      });

      // Bind to port if specified
      if (this.options?.port) {
        debug(`Binding to port ${this.options.port}...`);
        await this.socket.bind(this.options.port, this.options.host || '0.0.0.0');
      }

      this._initialized = true;
      debug('QuicTransport initialized successfully');
      this.emit('ready');

    } catch (error) {
      debug('QuicTransport initialization failed:', error);
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Alias for init() method to maintain compatibility with QuicModel expectations
   * ExpoQuicTransport from one.core uses listen() instead of init()
   */
  async listen(options?: QuicTransportOptions): Promise<void> {
    return this.init(options);
  }

  private handleMessage(data: Buffer, rinfo: UdpRemoteInfo): void {
    try {
      this.stats.packetsReceived++;
      this.stats.bytesReceived += data.length;

      // Try to parse as JSON message
      const message = JSON.parse(data.toString());
      const serviceType = message.serviceType || message.type || 0;

      debug(`Received message from ${rinfo.address}:${rinfo.port}, service: ${serviceType}`);

      // Route to registered service
      const handler = this.services.get(serviceType);
      if (handler) {
        handler(message.data || message, rinfo);
      } else {
        debug(`No handler for service type: ${serviceType}`);
      }

    } catch (error) {
      debug('Error handling message:', error);
      this.stats.errors++;
      this.emit('error', error);
    }
  }

  async send(data: Buffer | Uint8Array | string, address: string, port: number): Promise<void> {
    if (!this.socket) {
      throw new Error('QuicTransport not initialized');
    }

    try {
      let buffer: Buffer;
      if (typeof data === 'string') {
        buffer = Buffer.from(data);
      } else if (data instanceof Uint8Array) {
        buffer = Buffer.from(data);
      } else {
        buffer = data;
      }

      await this.socket.send(buffer, port, address);
      this.stats.packetsSent++;
      this.stats.bytesSent += buffer.length;
      
      debug(`Sent ${buffer.length} bytes to ${address}:${port}`);

    } catch (error) {
      debug('Error sending message:', error);
      this.stats.errors++;
      throw error;
    }
  }

  addService(serviceType: number, handler: (data: any, rinfo: UdpRemoteInfo) => void): void {
    this.services.set(serviceType, handler);
    debug(`Added service handler for type: ${serviceType}`);
  }

  removeService(serviceType: number): void {
    this.services.delete(serviceType);
    debug(`Removed service handler for type: ${serviceType}`);
  }

  clearServices(): void {
    this.services.clear();
    debug('Cleared all service handlers');
  }

  async getInfo(): Promise<{port: number, host: string} | null> {
    if (!this.socket) {
      return null;
    }

    try {
      const addressInfo = await this.socket.address();
      if (addressInfo) {
        return {
          port: addressInfo.port,
          host: addressInfo.address
        };
      }
    } catch (error) {
      debug('Error getting socket info:', error);
    }

    return {
      port: this.options?.port || 0,
      host: this.options?.host || '0.0.0.0'
    };
  }

  async close(): Promise<void> {
    debug('Closing QuicTransport...');
    
    if (this.socket) {
      await this.socket.close();
      this.socket = null;
    }
    
    this.services.clear();
    this._initialized = false;
    this.emit('close');
    debug('QuicTransport closed');
  }

  isInitialized(): boolean {
    return this._initialized;
  }

  getStats(): TransportStats {
    return { ...this.stats };
  }

  get stats(): TransportStats {
    return this.getStats();
  }

  async runDiagnostics(): Promise<string> {
    const isInit = this.isInitialized();
    const hasSocket = !!this.socket;
    const serviceCount = this.services.size;
    
    return `QuicTransport Diagnostics:
- Initialized: ${isInit}
- Socket: ${hasSocket ? 'Active' : 'None'}
- Services: ${serviceCount}
- Stats: ${JSON.stringify(this.stats, null, 2)}`;
  }
} 