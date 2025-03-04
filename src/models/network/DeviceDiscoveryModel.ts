/**
 * DeviceDiscoveryModel - Manages device discovery using QUIC transport
 * 
 * This model centralizes the discovery of network devices,
 * following the one.models pattern for consistency with other models.
 * It depends on QuicModel for network communication.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { QuicModel } from './QuicModel';
import { UDPSocket, RemoteInfo as UDPRemoteInfo } from '@refinio/one.core/lib/system/UDPModule';
import type { UdpSocket, UdpRemoteInfo } from './UdpModel';
import Debug from 'debug';
import { Buffer } from 'buffer';
import { createError } from '@refinio/one.core/lib/errors.js';

// Enable debug logging for discovery
Debug.enable('one:discovery:*');
const debug = Debug('one:discovery:model');

/**
 * Device discovery configuration
 */
export interface DeviceDiscoveryConfig {
  discoveryPort: number;
  host?: string;
  discoveryInterval?: number;
  maxDatagramSize?: number;
  maxAge?: number;
}

/**
 * Device capabilities
 */
export interface DeviceCapabilities {
  basicTransfer: boolean;
  security: boolean;
  video: boolean;
  audio: boolean;
  sensor: boolean;
  control: boolean;
}

/**
 * Device information
 */
export interface Device {
  id: string;
  name: string;
  type: string;
  capabilities: DeviceCapabilities;
  address: string;
  port: number;
  hasValidCredential: boolean;
  hasValidFirmware: boolean;
  lastSeen: number;
}

/**
 * DeviceDiscoveryModel - Manages device discovery
 * 
 * This model centralizes device discovery functionality,
 * depending on QuicModel for network communication.
 */
export class DeviceDiscoveryModel extends Model {
  // Private properties
  private _config: DeviceDiscoveryConfig;
  private _quicModel: QuicModel | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _discovering: boolean = false;
  private _discoveryInterval: number | null = null;
  private _discoveryStartTime: number = 0;
  private _discoverySocket: UdpSocket | UDPSocket | null = null;
  private _devices = new Map<string, Device>();
  private _pruneInterval: number | null = null;
  
  // Events
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onDiscoveryStarted = new OEvent<() => void>();
  public readonly onDiscoveryStopped = new OEvent<() => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  
  // Singleton instance
  private static _instance: DeviceDiscoveryModel | null = null;
  
  /**
   * Private constructor to enforce singleton pattern.
   * Use DeviceDiscoveryModel.getInstance() instead of new DeviceDiscoveryModel()
   */
  private constructor(config?: Partial<DeviceDiscoveryConfig>) {
    super();
    
    // Set default configuration
    this._config = {
      discoveryPort: 49497,
      host: '0.0.0.0',
      discoveryInterval: 5000,
      maxDatagramSize: 1500,
      maxAge: 30000,
      ...config
    };
    
    debug('Created DeviceDiscoveryModel singleton instance with config %o', this._config);
  }
  
  /**
   * Get the singleton instance of DeviceDiscoveryModel
   */
  public static getInstance(config?: Partial<DeviceDiscoveryConfig>): DeviceDiscoveryModel {
    if (!DeviceDiscoveryModel._instance) {
      DeviceDiscoveryModel._instance = new DeviceDiscoveryModel(config);
    } else if (config) {
      // Update config if provided
      DeviceDiscoveryModel._instance.updateConfig(config);
    }
    return DeviceDiscoveryModel._instance;
  }
  
  /**
   * Update discovery configuration
   */
  public updateConfig(config: Partial<DeviceDiscoveryConfig>): void {
    this._config = {
      ...this._config,
      ...config
    };
    debug('Updated config to %o', this._config);
  }
  
  /**
   * Initialize the discovery model
   */
  public async init(): Promise<void> {
    debug('Initializing DeviceDiscoveryModel');
    
    if (this._initializing || this._initialized) {
      debug('Already initializing or initialized, skipping');
      return;
    }
    
    this._initializing = true;
    
    try {
      // Get QuicModel instance
      if (!this._quicModel) {
        this._quicModel = QuicModel.getInstance();
        
        // Throw error if QuicModel is not available instead of trying to initialize it
        if (!this._quicModel) {
          throw new Error('QuicModel is not available. Please ensure it is properly initialized before using DeviceDiscoveryModel.');
        }
      }
      
      // Initialize QuicModel if needed - handle potential initialization errors
      if (!this._quicModel.isInitialized()) {
        debug('Initializing QUIC Model first');
        try {
          await this._quicModel.init();
          debug('QUIC Model initialized');
        } catch (error) {
          // Instead of continuing with limited functionality, throw an error
          debug('QUIC Model initialization failed');
          throw error instanceof Error ? error : new Error(`Failed to initialize QuicModel: ${String(error)}`);
        }
      }
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      
      debug('DeviceDiscoveryModel initialized successfully');
    } catch (error) {
      this._initializing = false;
      debug('Error initializing DeviceDiscoveryModel', error);
      const err = error instanceof Error ? error : new Error(String(error));
      this.onError.emit(err);
      throw err;
    }
  }
  
  /**
   * Check if device discovery is initialized
   */
  public isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Check if device discovery is active
   */
  public isDiscovering(): boolean {
    return this._discovering;
  }
  
  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    debug('Starting device discovery');
    
    if (!this._initialized) {
      debug('DeviceDiscoveryModel not initialized, initializing first');
      await this.init();
      debug('Initialized DeviceDiscoveryModel');
    }
    
    if (this._discovering) {
      debug('Already discovering, no need to start again');
      return;
    }
    
    this._discovering = true;
    this._discoveryStartTime = Date.now();
    
    try {
      // Get discovery socket from QuicModel
      if (this._quicModel) {
        // Await the promise from getDiscoverySocket
        this._discoverySocket = await this._quicModel.getDiscoverySocket();
        
        if (!this._discoverySocket) {
          const error = new Error('No discovery socket available from QuicModel');
          this.onError.emit(error);
          throw error;
        }
        
        // Verify that the socket has necessary methods
        if (typeof this._discoverySocket.on !== 'function') {
          debug('Socket does not have proper event methods. Creating a basic event wrapper.');
          // Create basic event handling if not available
          const eventHandlers: Record<string, Array<(...args: any[]) => void>> = {};
          
          this._discoverySocket.on = function(event: string, listener: (...args: any[]) => void): any {
            if (!eventHandlers[event]) {
              eventHandlers[event] = [];
            }
            eventHandlers[event].push(listener);
            return this;
          };
          
          this._discoverySocket.emit = function(event: string, ...args: any[]): boolean {
            const handlers = eventHandlers[event];
            if (handlers) {
              handlers.forEach(handler => handler(...args));
              return true;
            }
            return false;
          };
        }
      } else {
        const error = new Error('QuicModel is not available');
        this.onError.emit(error);
        throw error;
      }

      // Setup message handler for UDP discovery
      const messageHandler = (data: Buffer, rinfo: UDPRemoteInfo) => {
        debug('Received discovery message from %s:%d', rinfo.address, rinfo.port);
        this.handleDiscoveryResponse(data, rinfo);
      };
      
      // Register message handler if we have a discovery socket
      if (this._discoverySocket && typeof this._discoverySocket.on === 'function') {
        this._discoverySocket.on('message', messageHandler);
      } else {
        const error = new Error('No discovery socket available for registering message handler');
        debug('No discovery socket available, UDP discovery will be disabled');
        this.onError.emit(error);
        throw error;
      }
      
      // Send initial discovery request
      await this.sendDiscoveryRequest();
      
      // Set up the discovery interval
      this._discoveryInterval = setInterval(() => {
        this.sendDiscoveryRequest().catch(error => {
          debug('Error sending discovery request: %o', error);
          // Error is already emitted in sendDiscoveryRequest
        });
      }, this._config.discoveryInterval || 5000) as unknown as number;
      
      // Emit discovery started event
      this.onDiscoveryStarted.emit();
      
      // Set up pruning interval if maxAge is set
      if (this._config.maxAge) {
        this._pruneInterval = setInterval(() => {
          this.pruneOldDevices();
        }, (this._config.maxAge || 30000) / 2) as unknown as number;
      }
    } catch (error) {
      this._discovering = false;
      debug('Error starting discovery: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to start discovery: ${String(error)}`);
      this.onError.emit(err);
      throw err;
    }
  }
  
  /**
   * Stop discovery process
   */
  public async stopDiscovery(): Promise<void> {
    debug('Stopping discovery process');
    
    if (!this._discovering) {
      debug('Not discovering, nothing to stop');
      return;
    }
    
    this._discovering = false;
    
    try {
      // Clear intervals
      if (this._discoveryInterval !== null) {
        clearInterval(this._discoveryInterval);
        this._discoveryInterval = null;
      }
      
      if (this._pruneInterval !== null) {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
      }
      
      // Don't close the discovery socket - QuicModel manages it
      this._discoverySocket = null;
      
      // Emit discovery stopped event
      this.onDiscoveryStopped.emit();
      
      debug('Discovery process stopped');
    } catch (error) {
      debug('Error stopping discovery: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to stop discovery: ${String(error)}`);
      this.onError.emit(err);
      throw err;
    }
  }
  
  /**
   * Handle a discovery response
   */
  private handleDiscoveryResponse(data: Buffer, rinfo: UDPRemoteInfo): void {
    debug('Received discovery response from %s:%d', rinfo.address, rinfo.port);
    
    try {
      // Parse the message
      const message = JSON.parse(data.toString());
      
      // Check if this is a valid device response
      if (!message.deviceId) {
        debug('Ignoring message without deviceId');
        return;
      }
      
      // Create or update device
      const device: Device = {
        id: message.deviceId,
        name: message.name || `Device-${message.deviceId.slice(0, 8)}`,
        type: message.type || 'unknown',
        capabilities: this.decodeCapabilities(message.capabilities || 0),
        address: rinfo.address,
        port: rinfo.port,
        hasValidCredential: message.hasValidCredential || false,
        hasValidFirmware: message.hasValidFirmware || false,
        lastSeen: Date.now()
      };
      
      // Check if this is a new device
      const isNewDevice = !this._devices.has(device.id);
      
      // Store the device
      this._devices.set(device.id, device);
      
      // Emit appropriate event
      if (isNewDevice) {
        debug('Discovered new device: %s (%s) at %s:%d', device.id, device.name, device.address, device.port);
        this.onDeviceDiscovered.emit(device);
      } else {
        debug('Updated existing device: %s', device.id);
        this.onDeviceUpdated.emit(device);
      }
    } catch (error) {
      debug('Error handling discovery response: %o', error);
      
      // Emit error event using OEvent
      const err = error instanceof Error ? error : new Error(`Error handling discovery response: ${String(error)}`);
      this.onError.emit(err);
      
      // We don't throw here because we want to continue listening for other responses
    }
  }
  
  /**
   * Decode device capabilities
   */
  private decodeCapabilities(capabilitiesBitmap: number): DeviceCapabilities {
    return {
      basicTransfer: (capabilitiesBitmap & 0x01) !== 0,
      security: (capabilitiesBitmap & 0x02) !== 0,
      video: (capabilitiesBitmap & 0x04) !== 0,
      audio: (capabilitiesBitmap & 0x08) !== 0,
      sensor: (capabilitiesBitmap & 0x10) !== 0,
      control: (capabilitiesBitmap & 0x20) !== 0
    };
  }
  
  /**
   * Send a discovery request to find devices on the network
   */
  private async sendDiscoveryRequest(): Promise<void> {
    debug('Sending discovery request');
    console.log('[DeviceDiscoveryModel] Preparing to send discovery request');
    
    // 1. Single validation check for initialization state
    if (!this._initialized || !this._quicModel) {
      const errorCode = !this._initialized ? 'DDM-NINIT1' : 'DDM-NQMOD1';
      const errorMessage = !this._initialized ? 
        'DeviceDiscoveryModel is not initialized' : 
        'QuicModel is not available';
      
      const error = createError(errorCode, { message: errorMessage });
      this.onError.emit(error);
      throw error;
    }
    
    try {
      // 2. Prepare discovery packet - simplified control flow
      console.log('[DeviceDiscoveryModel] Creating discovery packet');
      const discoveryData = {
        type: 'discovery',
        timestamp: Date.now()
      };
      
      // Create JSON string with single try-catch
      let jsonString;
      try {
        jsonString = JSON.stringify(discoveryData);
        console.log('[DeviceDiscoveryModel] JSON string created, length:', jsonString.length);
      } catch (jsonError) {
        console.error('[DeviceDiscoveryModel] Error creating JSON string:', jsonError);
        throw createError('DDM-JSON1', {
          message: `Failed to create discovery packet JSON: ${String(jsonError)}`
        });
      }
      
      // Validate jsonString is not undefined before proceeding
      if (!jsonString) {
        throw createError('DDM-JSON2', {
          message: 'Failed to create discovery packet: JSON string is empty or undefined'
        });
      }
      
      // 4. Get socket and send packet - streamlined process
      console.log('[DeviceDiscoveryModel] Getting discovery socket from QuicModel');
      
      // Try to reuse existing socket before creating a new one
      const socket = this._discoverySocket || await this._quicModel.getDiscoverySocket();
      
      if (!socket) {
        throw createError('DDM-SOCK1', {
          message: 'Failed to get discovery socket'
        });
      }
      
      // Store the socket for reuse
      if (!this._discoverySocket && socket) {
        this._discoverySocket = socket;
      }
      
      // 5. Send the discovery packet
      const port = this._config.discoveryPort;
      
      // Validate port is a valid number in the valid range for UDP ports
      if (port === undefined || port === null || typeof port !== 'number' || isNaN(port) || port <= 0 || port > 65535) {
        const error = createError('DDM-PORT1', {
          message: `Invalid discovery port: ${port}`
        });
        console.error('[DeviceDiscoveryModel] Invalid discovery port:', {
          port,
          portType: typeof port
        });
        throw error;
      }
      
      console.log(`[DeviceDiscoveryModel] Sending discovery broadcast to port ${port}`);
      
      // Send the jsonString directly instead of the Buffer to avoid type issues
      console.log('[DeviceDiscoveryModel] Sending discovery broadcast with jsonString:', { 
        length: jsonString.length, 
        port, 
        broadcast: '255.255.255.255',
        jsonStringType: typeof jsonString,
        jsonStringFirstChars: jsonString.substring(0, 20) + '...' // Log first 20 chars for debugging
      });
      
      try {
        await socket.send(jsonString, port, '255.255.255.255');
        console.log('[DeviceDiscoveryModel] Discovery request sent successfully');
      } catch (sendError) {
        console.error('[DeviceDiscoveryModel] Error sending discovery packet:', sendError);
        throw createError('DDM-SEND2', {
          message: `Error sending discovery packet: ${sendError instanceof Error ? sendError.message : String(sendError)}`,
          cause: sendError
        });
      }
      
    } catch (error) {
      // 6. Consolidated error handling
      debug('Error sending discovery request: %o', error);
      console.error('[DeviceDiscoveryModel] Error sending discovery request:', error);
      
      // Create a standardized error with the original as cause
      const wrappedError = createError('DDM-SEND1', {
        message: `Failed to send discovery request: ${error instanceof Error ? error.message : String(error)}`,
        cause: error
      });
      
      this.onError.emit(wrappedError);
      throw wrappedError;
    }
  }
  
  /**
   * Prune old devices
   * 
   * This method removes devices that haven't been seen in a while.
   */
  public pruneOldDevices(maxAge: number = 30000): void {
    const now = Date.now();
    const lostDevices: string[] = [];
    
    debug('Pruning devices older than %d ms', maxAge);
    
    for (const [deviceId, device] of this._devices.entries()) {
      if (now - device.lastSeen > maxAge) {
        this._devices.delete(deviceId);
        lostDevices.push(deviceId);
        debug('Removed old device: %s', deviceId);
      }
    }
    
    // Emit events for lost devices
    lostDevices.forEach(deviceId => {
      this.onDeviceLost.emit(deviceId);
    });
    
    if (lostDevices.length > 0) {
      debug('Pruned %d old devices', lostDevices.length);
    }
  }
  
  /**
   * Get all discovered devices
   */
  public getDevices(): Device[] {
    return Array.from(this._devices.values());
  }
  
  /**
   * Get a specific device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this._devices.get(deviceId);
  }
  
  /**
   * Shut down device discovery
   * 
   * This method stops discovery and cleans up resources.
   */
  public async shutdown(): Promise<void> {
    if (!this._initialized) {
      debug('Not initialized, nothing to shut down');
      return;
    }
    
    debug('Shutting down device discovery');
    
    try {
      // Stop discovery if active
      if (this._discovering) {
        await this.stopDiscovery();
      }
      
      // Close the discovery socket if it exists
      if (this._discoverySocket) {
        try {
          await this._discoverySocket.close();
        } catch (error) {
          debug('Error closing discovery socket: %o', error);
          const err = error instanceof Error ? error : new Error(`Failed to close discovery socket: ${String(error)}`);
          this.onError.emit(err);
          // Don't throw here to allow continued cleanup
        }
        this._discoverySocket = null;
      }
      
      // Clear model references
      this._quicModel = null;
      
      // Clear device map
      this._devices.clear();
      
      // Mark as not initialized
      this._initialized = false;
      
      debug('Device discovery shut down successfully');
    } catch (error) {
      debug('Error during shutdown: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to shut down device discovery: ${String(error)}`);
      this.onError.emit(err);
      throw err;
    }
  }
  
  /**
   * Ensure the singleton instance is initialized
   * This can be called from anywhere to make sure device discovery exists
   */
  public static async ensureInitialized(config?: Partial<DeviceDiscoveryConfig>): Promise<DeviceDiscoveryModel> {
    const instance = DeviceDiscoveryModel.getInstance(config);
    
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
      await instance.init();
    } catch (error) {
      debug('ensureInitialized: Initialization failed: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to initialize DeviceDiscoveryModel: ${String(error)}`);
      instance.onError.emit(err);
      // Continue and return the instance even if initialization failed
      // This prevents repeated initialization attempts
    }
    
    return instance;
  }
} 