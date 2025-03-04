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
  private _discoverySocket: UdpSocket | null = null;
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
      
      // CRITICAL FIX: ALWAYS ensure config exists before proceeding
      // STEP 1: Initialize configuration if missing
      if (!this._config) {
        console.log('[DeviceDiscoveryModel] No configuration found! Creating default configuration');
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
      
      // CRITICAL FIX: Register message handler BEFORE any other socket operations
      // to prevent undefined handler errors in the native layer
      const messageHandler = (data: Buffer, rinfo: UdpRemoteInfo) => {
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
      console.log('[DeviceDiscoveryModel] Registering discovery message handler BEFORE any socket operations');
      socket.on('message', messageHandler);
      console.log('[DeviceDiscoveryModel] Registered discovery message handler');
      
      // STEP 5: Send initial discovery request - NOW it's safe to send after handler is registered
      try {
        console.log('[DeviceDiscoveryModel] Sending initial discovery request');
        await this.sendDiscoveryRequest();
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
          await this.sendDiscoveryRequest();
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
          // Clean up socket reference - QuicModel manages the actual socket lifecycle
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
  private handleDiscoveryResponse(data: Buffer, rinfo: UdpRemoteInfo): void {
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
      console.log('[DeviceDiscoveryModel] Creating discovery data');
      
      // CRITICAL FIX: ensure default values are always provided
      const defaultData: DiscoveryData = {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: 'unknown',
        deviceName: 'Unnamed Device',
        deviceType: 'unknown',
        capabilities: [],
        version: '1.0.0'
      };
      
      // Start with defaults and override with config data
      const deviceConfig = this._config;
      if (!deviceConfig) {
        console.warn('[DeviceDiscoveryModel] No device config found, using default discovery data');
        return defaultData;
      }
      
      const discoveryData: DiscoveryData = {
        ...defaultData,
        deviceId: deviceConfig.deviceId || defaultData.deviceId,
        timestamp: Date.now(),
        type: 'discovery',
        capabilities: Array.isArray(deviceConfig.capabilities) ? deviceConfig.capabilities : 
                      (deviceConfig.capabilities ? [] : defaultData.capabilities),
        deviceName: deviceConfig.deviceName || defaultData.deviceName,
        deviceType: deviceConfig.deviceType || defaultData.deviceType,
        version: deviceConfig.version || defaultData.version
      };
      
      // Remove the redundant if blocks since we're now setting all properties above
      
      console.log('[DeviceDiscoveryModel] Created discovery data:', JSON.stringify(discoveryData));
      return discoveryData;
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error creating discovery data:', error);
      // Return minimal valid data to ensure discovery can continue
      return {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: 'error-recovery',
        deviceName: 'Error Recovery Device',
        deviceType: 'unknown',
        capabilities: [],
        version: '1.0.0'
      };
    }
  }
  
  /**
   * Send a discovery request to the broadcast address
   */
  private async sendDiscoveryRequest(): Promise<void> {
    debug('Sending discovery request');
    
    try {
      // Check if the socket is available
      const socket = this._discoverySocket;
      if (!socket) {
        throw new Error('Discovery socket not available');
      }
      
      // Check if we have valid discovery port configuration
      const discoveryPort = this._config.discoveryPort;
      if (!discoveryPort || typeof discoveryPort !== 'number' || discoveryPort <= 0 || discoveryPort > 65535) {
        throw new Error(`Invalid discovery port: ${discoveryPort}`);
      }
      
      // Create discovery message
      const message = this.createDiscoveryData();
      const jsonString = JSON.stringify(message);
      const messageBuffer = Buffer.from(jsonString, 'utf8');
      
      console.log('[DeviceDiscoveryModel] Created discovery message:', { 
        length: messageBuffer.length,
        type: message.type
      });
      
      // Send using socket (standard port and broadcast address)
      await socket.send(messageBuffer, discoveryPort, '255.255.255.255');
      console.log('[DeviceDiscoveryModel] Discovery request sent successfully');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error sending discovery request:', error);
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