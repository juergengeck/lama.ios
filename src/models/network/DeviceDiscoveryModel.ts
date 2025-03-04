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
import { EventEmitter } from 'events';

// Enable debug logging for discovery
Debug.enable('one:discovery:*');
const debug = Debug('one:discovery:model');

/**
 * Device discovery configuration
 */
export interface DeviceDiscoveryConfig {
  discoveryPort: number;
  discoveryInterval: number;
  maxAge: number;
  host?: string;
  maxDatagramSize?: number;
  // Device information for discovery
  deviceId?: string;
  deviceName?: string;
  deviceType?: string;
  capabilities?: string[] | Record<string, boolean>;
  version?: string;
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
 * Discovery data interface
 */
interface DiscoveryData {
  type: string;
  timestamp: number;
  deviceId: string;
  deviceName: string;
  deviceType: string;
  capabilities: string[] | Record<string, boolean>;
  version: string;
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
   * @param config Optional configuration for discovery
   */
  async startDiscovery(config?: Partial<DeviceDiscoveryConfig>): Promise<void> {
    try {
      // Prevent concurrent discovery starts
      if (this._discovering) {
        console.log('[DeviceDiscoveryModel] Discovery already in progress, ignoring request');
        return;
      }
      
      debug('Starting discovery with config: %o', config);
      console.log('[DeviceDiscoveryModel] Starting discovery with config:', {
        hasConfig: config !== null && config !== undefined,
        providedConfig: config ? JSON.stringify(config) : 'undefined/null',
        currentConfig: this._config ? {
          discoveryPort: this._config.discoveryPort,
          discoveryInterval: this._config.discoveryInterval,
          maxAge: this._config.maxAge,
          deviceId: this._config.deviceId || '(not set)'
        } : 'null'
      });
      
      // STEP 1: Initialize or update configuration
      // Either initialize config if not set, or merge with provided config
      if (!this._config) {
        this._config = {
          discoveryPort: 49497,
          discoveryInterval: 5000,
          maxAge: 30000,
          deviceId: `device_${Date.now()}`,
          deviceName: 'Unnamed Device',
          deviceType: 'unknown',
          capabilities: {},
          version: '1.0.0'
        };
        console.log('[DeviceDiscoveryModel] Created default config');
      }
      
      // Apply provided config if any
      if (config) {
        this._config = { ...this._config, ...config };
        console.log('[DeviceDiscoveryModel] Applied provided config');
      }
      
      // STEP 2: Ensure required config values with defaults
      // Network settings
      if (!this._config.discoveryPort || 
          typeof this._config.discoveryPort !== 'number' || 
          this._config.discoveryPort <= 0 || 
          this._config.discoveryPort > 65535) {
        this._config.discoveryPort = 49497;
      }
      
      if (!this._config.discoveryInterval || this._config.discoveryInterval < 1000) {
        this._config.discoveryInterval = 5000;
      }
      
      if (!this._config.maxAge || this._config.maxAge < 1000) {
        this._config.maxAge = 30000;
      }
      
      // Device identification (required for discovery messages)
      if (!this._config.deviceId) {
        this._config.deviceId = `device_${Date.now()}`;
      }
      
      if (!this._config.deviceName) {
        this._config.deviceName = 'Unnamed Device';
      }
      
      if (!this._config.deviceType) {
        this._config.deviceType = 'unknown';
      }
      
      if (!this._config.capabilities) {
        this._config.capabilities = {};
      }
      
      if (!this._config.version) {
        this._config.version = '1.0.0';
      }
      
      console.log('[DeviceDiscoveryModel] Final config:', this._config);
      
      // STEP 3: Get the discovery socket from QuicModel (transport layer)
      if (!this._quicModel) {
        throw new Error('QuicModel is required for discovery');
      }
      
      console.log('[DeviceDiscoveryModel] Getting discovery socket from QuicModel');
      const socket = await this._quicModel.getDiscoverySocket(this._config.discoveryPort);
      
      if (!socket) {
        throw new Error('Failed to get discovery socket from QuicModel');
      }
      
      // Store the socket for use during discovery
      this._discoverySocket = socket;
      console.log('[DeviceDiscoveryModel] Got discovery socket:', { 
        id: socket.id,
        hasSendMethod: typeof socket.send === 'function' 
      });
      
      // STEP 4: Set up socket message handler for discovery responses
      // Ensure the socket has proper event handling methods
      if (!socket.on || typeof socket.on !== 'function') {
        throw new Error('Discovery socket does not support event handling');
      }
      
      const messageHandler = (data: Buffer, rinfo: UDPRemoteInfo) => {
        if (!data || !rinfo) {
          console.warn('[DeviceDiscoveryModel] Received invalid discovery message:', { 
            hasData: !!data, 
            hasRinfo: !!rinfo 
          });
          return;
        }
        
        console.log('[DeviceDiscoveryModel] Received discovery message from:', {
          address: rinfo.address,
          port: rinfo.port,
          dataLength: data?.length
        });
        
        this.handleDiscoveryResponse(data, rinfo);
      };
      
      // Register message handler with socket
      socket.on('message', messageHandler);
      console.log('[DeviceDiscoveryModel] Registered discovery message handler');
      
      // STEP 5: Send initial discovery request
      try {
        console.log('[DeviceDiscoveryModel] Sending initial discovery request');
        await this.sendDiscoveryRequest(socket, this._config.discoveryPort);
        console.log('[DeviceDiscoveryModel] Initial discovery request sent');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error sending initial discovery request:', error);
      }
      
      // STEP 6: Set up discovery interval for periodic requests
      if (this._discoveryInterval) {
        clearInterval(this._discoveryInterval);
        this._discoveryInterval = null;
      }
      
      this._discoveryInterval = setInterval(async () => {
        if (!this._discoverySocket) return;
        
        try {
          await this.sendDiscoveryRequest(this._discoverySocket, this._config.discoveryPort);
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error sending periodic discovery request:', error);
        }
      }, this._config.discoveryInterval) as unknown as number;
      
      console.log('[DeviceDiscoveryModel] Set up discovery interval:', this._config.discoveryInterval);
      
      // STEP 7: Set up pruning interval to remove stale devices
      if (this._pruneInterval) {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
      }
      
      this._pruneInterval = setInterval(() => {
        this.pruneOldDevices(this._config.maxAge);
      }, this._config.maxAge / 2) as unknown as number;
      
      console.log('[DeviceDiscoveryModel] Set up prune interval:', this._config.maxAge / 2);
      
      // STEP 8: Update model state and notify listeners
      this._discovering = true;
      this._discoveryStartTime = Date.now();
      this.onDiscoveryStarted.emit();
      
      console.log('[DeviceDiscoveryModel] Discovery started successfully');
      
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error in startDiscovery:', error);
      throw error;
    }
  }
  
  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    debug('Stopping discovery');
    console.log('[DeviceDiscoveryModel] Stopping discovery');
    
    try {
      // Clear discovery interval
      if (this._discoveryInterval) {
        clearInterval(this._discoveryInterval);
        this._discoveryInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared discovery interval');
      }
      
      // Clear prune interval
      if (this._pruneInterval) {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared prune interval');
      }
      
      // Remove message handler if socket exists
      if (this._discoverySocket) {
        try {
          // Try to remove message handlers - handle different socket types
          const socket = this._discoverySocket as any; // Use any to bypass type checking
          
          if (socket.removeListener && typeof socket.removeListener === 'function') {
            // If we had stored the actual listener reference, we could remove it
            console.log('[DeviceDiscoveryModel] Socket supports removeListener but we don\'t have the reference');
          }
          
          // Some socket implementations might support removeAllListeners
          if (socket.removeAllListeners && typeof socket.removeAllListeners === 'function') {
            socket.removeAllListeners('message');
            console.log('[DeviceDiscoveryModel] Removed all message listeners from socket');
          }
          
          // Don't close the socket - QuicModel manages it
          this._discoverySocket = null;
          console.log('[DeviceDiscoveryModel] Released discovery socket reference');
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error cleaning up discovery socket:', error);
        }
      }
      
      // Update state
      this._discovering = false;
      
      // Emit event
      this.onDiscoveryStopped.emit();
      console.log('[DeviceDiscoveryModel] Discovery stopped successfully');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error stopping discovery:', error);
      throw error;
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
   * Create discovery data for sending in discovery requests
   * @returns Discovery data object with device information
   */
  private createDiscoveryData(): DiscoveryData {
    try {
      debug('Creating discovery data');
      console.log('[DeviceDiscoveryModel] TRACE: Starting to create discovery data');
      
      // Get device info from config
      const deviceId = this._config.deviceId || '';
      const deviceName = this._config.deviceName || '';
      const deviceType = this._config.deviceType || 'unknown';
      const capabilities = this._config.capabilities || {};
      const version = this._config.version || '1.0.0';
      
      console.log('[DeviceDiscoveryModel] TRACE: Using config values:', {
        deviceId: deviceId || '(empty)',
        deviceName: deviceName || '(empty)',
        deviceType,
        hasCapabilities: capabilities !== null && capabilities !== undefined,
        version
      });
      
      // CRITICAL FIX: Validate required values and provide defaults
      if (!deviceId) {
        console.warn('[DeviceDiscoveryModel] TRACE WARNING: Missing deviceId in discovery config, using fallback');
        // Generate a fallback ID if needed - using timestamp for uniqueness
        const fallbackId = `device_${Date.now()}`;
        console.log('[DeviceDiscoveryModel] TRACE: Using fallback deviceId:', fallbackId);
      }
      
      if (!deviceName) {
        console.warn('[DeviceDiscoveryModel] TRACE WARNING: Missing deviceName in discovery config, using fallback');
      }
      
      // Create discovery data object with default values for missing fields
      const discoveryData: DiscoveryData = {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: deviceId || `device_${Date.now()}`,
        deviceName: deviceName || 'Unnamed Device',
        deviceType: deviceType || 'unknown',
        capabilities: capabilities || {},
        version: version || '1.0.0'
      };
      
      console.log('[DeviceDiscoveryModel] TRACE: Created discovery data:', {
        objectType: typeof discoveryData,
        timestamp: discoveryData.timestamp,
        deviceId: discoveryData.deviceId,
        deviceName: discoveryData.deviceName,
        capabilitiesType: typeof discoveryData.capabilities,
        isValid: discoveryData !== null && 
                discoveryData.deviceId && 
                discoveryData.deviceName && 
                discoveryData.timestamp > 0
      });
      
      return discoveryData;
    } catch (error) {
      console.error('[DeviceDiscoveryModel] TRACE ERROR: Error creating discovery data:', error);
      console.error('[DeviceDiscoveryModel] TRACE ERROR: Error details:', {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : 'No stack available',
        config: this._config ? JSON.stringify(this._config) : 'null/undefined'
      });
      
      // CRITICAL FIX: Return a minimal valid discovery data object instead of throwing
      const fallbackData: DiscoveryData = {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: `device_${Date.now()}`,
        deviceName: 'Error Recovery Device',
        deviceType: 'unknown',
        capabilities: {},
        version: '1.0.0'
      };
      
      console.log('[DeviceDiscoveryModel] TRACE: Returning fallback discovery data after error');
      return fallbackData;
    }
  }
  
  /**
   * Send a discovery request to the network
   * @param socket The UDP socket to use for sending
   * @param port The port to send to (default: 49497)
   */
  private async sendDiscoveryRequest(socket: UdpSocket | UDPSocket, port: number = 49497): Promise<void> {
    try {
      debug('Sending discovery request on port %d', port);
      console.log('[DeviceDiscoveryModel] Sending discovery request on port:', port);
      
      // Validate socket
      if (!socket) {
        throw new Error('Cannot send discovery request: Socket is null or undefined');
      }
      
      if (!socket.send || typeof socket.send !== 'function') {
        throw new Error('Cannot send discovery request: Socket has no send method');
      }
      
      // Create discovery data with complete device info
      const discoveryData: DiscoveryData = {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: this._config?.deviceId || `device_${Date.now()}`,
        deviceName: this._config?.deviceName || 'Unnamed Device',
        deviceType: this._config?.deviceType || 'unknown',
        capabilities: this._config?.capabilities || {},
        version: this._config?.version || '1.0.0'
      };
      
      // Convert to JSON string (with safeguards)
      let jsonString: string;
      try {
        jsonString = JSON.stringify(discoveryData);
        if (!jsonString) {
          throw new Error('JSON stringify resulted in empty string');
        }
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error creating JSON for discovery:', error);
        // Create a minimal valid JSON as fallback
        jsonString = JSON.stringify({
          type: 'discovery',
          timestamp: Date.now(),
          deviceId: `fallback_${Date.now()}`
        });
      }
      
      // Create buffer from JSON string (with error handling)
      let messageBuffer: Buffer;
      try {
        messageBuffer = Buffer.from(jsonString, 'utf8');
        if (!messageBuffer || messageBuffer.length === 0) {
          throw new Error('Created buffer is empty');
        }
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error creating buffer for discovery:', error);
        // Create a minimal valid buffer as fallback
        messageBuffer = Buffer.from('{"type":"discovery_minimal"}', 'utf8');
      }
      
      // Validate port
      if (!port || typeof port !== 'number' || port <= 0 || port > 65535) {
        console.warn('[DeviceDiscoveryModel] Invalid port for send, using default:', port);
        port = 49497; // Default fallback
      }
      
      // Send the buffer - with type handling for different socket implementations
      try {
        console.log('[DeviceDiscoveryModel] Sending discovery buffer:', { 
          length: messageBuffer.length,
          port,
          broadcast: '255.255.255.255'
        });
        
        // Convert to a string if needed for some socket implementations
        // This handles both type compatibility issues between different socket types
        const sendData: any = messageBuffer;
        await socket.send(sendData, port, '255.255.255.255');
        console.log('[DeviceDiscoveryModel] Discovery request sent successfully');
      } catch (sendError) {
        console.error('[DeviceDiscoveryModel] Error sending discovery request:', sendError);
        throw new Error(`Failed to send discovery: ${sendError instanceof Error ? sendError.message : String(sendError)}`);
      }
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error in sendDiscoveryRequest:', error);
      throw error;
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