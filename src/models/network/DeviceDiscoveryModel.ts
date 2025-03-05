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
 * Uses QuicModel for transport and manages discovery of devices on the network
 * Generates and handles discovery messages, maintains a list of available devices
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
  
  // Add constant for socket user ID
  private static readonly SOCKET_USER_ID = 'DeviceDiscoveryModel';
  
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
   * Sets the QuicModel instance used for socket management.
   * This must be called before init() to avoid errors.
   * 
   * @param quicModel The QuicModel instance to use
   */
  public setQuicModel(quicModel: QuicModel | null): void {
    if (!quicModel) {
      console.warn('DeviceDiscoveryModel: Null QuicModel provided to setQuicModel');
      this._quicModel = null;
      return;
    }
    
    this._quicModel = quicModel;
    
    // Register for socket state change events
    this._quicModel.onSocketStateChanged.listen((status: 'created' | 'closed' | 'error', socketId?: string) => {
      if (status === 'created') {
        // When socket is created, start discovery if it was previously active
        if (this._discovering) {
          this.startDiscovery();
        }
      } else if (status === 'closed' || status === 'error') {
        // When socket is closed or has error, pause discovery
        if (this._discovering) {
          this._stopDiscoveryInternal(false); // Stop without changing active state
        }
      }
    });
    
    console.log('DeviceDiscoveryModel: QuicModel set successfully');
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
   * Initialize the model
   * Sets up required dependencies and configurations
   */
  public async init(): Promise<void> {
    debug('Initializing DeviceDiscoveryModel');
    console.log('[DeviceDiscoveryModel] Initializing DeviceDiscoveryModel');
    
    if (this._initialized) {
      debug('Already initialized');
      console.log('[DeviceDiscoveryModel] Already initialized');
      return;
    }
    
    if (this._initializing) {
      debug('Initialization already in progress');
      console.log('[DeviceDiscoveryModel] Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    
    try {
      // STEP 1: Validate QuicModel is available
      if (!this._quicModel) {
        throw new Error('QuicModel is not available. Please ensure it is properly initialized before using DeviceDiscoveryModel.');
      }
      
      // STEP 2: Initialize the config with reasonable defaults if not provided
      if (!this._config) {
        this._config = {
          discoveryPort: 49497,
          discoveryInterval: 5000,
          maxAge: 30000
        };
      }
      
      // Set default values if not provided
      if (!this._config.discoveryPort) {
        this._config.discoveryPort = 49497;
      }
      
      if (!this._config.discoveryInterval) {
        this._config.discoveryInterval = 5000;
      }
      
      if (!this._config.maxAge) {
        this._config.maxAge = 30000;
      }
      
      if (!this._config.host) {
        this._config.host = '255.255.255.255';
      }
      
      if (!this._config.maxDatagramSize) {
        this._config.maxDatagramSize = 1400;
      }
      
      if (!this._config.deviceId) {
        this._config.deviceId = `device-${Math.random().toString(36).substr(2, 9)}`;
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
      
      console.log('[DeviceDiscoveryModel] Initialized with config:', this._config);
      
      // Set initialized state
      this._initialized = true;
      this._initializing = false;
      
      debug('DeviceDiscoveryModel initialized successfully');
      console.log('[DeviceDiscoveryModel] DeviceDiscoveryModel initialized successfully');
    } catch (error) {
      this._initializing = false;
      debug('Error initializing DeviceDiscoveryModel', error);
      console.error('[DeviceDiscoveryModel] Error initializing DeviceDiscoveryModel', error);
      throw error;
    }
  }
  
  /**
   * Start the discovery process
   * @param config Optional configuration
   */
  async startDiscovery(config?: Partial<DeviceDiscoveryConfig>): Promise<void> {
    try {
      // If already discovering, just return - shouldn't try to start again
      if (this._discovering) {
        console.log('[DeviceDiscoveryModel] Discovery already in progress, ignoring request');
        return;
      }
      
      // Ensure the model is initialized
      if (!this._initialized) {
        await this.init();
      }
      
      // Update config if provided
      if (config) {
        this.updateConfig(config);
      }
      
      console.log('[DeviceDiscoveryModel] Starting discovery with config:', {
        port: this._config.discoveryPort,
        interval: this._config.discoveryInterval,
        maxAge: this._config.maxAge,
        host: this._config.host
      });
      
      // CRITICAL FIX: Check for valid QuicModel before proceeding
      if (!this._quicModel) {
        throw new Error('Cannot start discovery: QuicModel not available');
      }
      
      // Reset discovery start time
      this._discoveryStartTime = Date.now();
      
      // CRITICAL FIX: ALWAYS ensure config exists before proceeding
      if (!this._config) {
        console.log('[DeviceDiscoveryModel] No configuration found! Creating default configuration');
        this._config = {
          discoveryPort: 49497,
          discoveryInterval: 5000,
          maxAge: 30000
        };
      }
      
      // STEP 1: Fill in any missing config values with defaults
      if (!this._config.discoveryInterval) {
        this._config.discoveryInterval = 5000;
      }
      
      if (!this._config.discoveryPort) {
        this._config.discoveryPort = 49497;
      }
      
      if (!this._config.maxAge) {
        this._config.maxAge = 30000;
      }
      
      // Apply provided config
      if (config) {
        Object.assign(this._config, config);
        console.log('[DeviceDiscoveryModel] Applied provided config');
      }
      
      // STEP 3: Acquire the discovery socket from QuicModel
      console.log('[DeviceDiscoveryModel] Acquiring discovery socket from QuicModel');
      const socket = await this._quicModel.acquireDiscoverySocket(
        DeviceDiscoveryModel.SOCKET_USER_ID,
        this._config.discoveryPort
      );
      
      if (!socket) {
        throw new Error('Failed to acquire discovery socket from QuicModel');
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
      const messageHandler = (data: Buffer, rinfo: UdpRemoteInfo) => {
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
      
      // STEP 7: Set up device pruning interval - remove devices that haven't been seen in a while
      if (this._pruneInterval) {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
      }
      
      this._pruneInterval = setInterval(() => {
        this.pruneOldDevices(this._config.maxAge);
      }, this._config.maxAge / 2) as unknown as number;
      
      console.log('[DeviceDiscoveryModel] Set up prune interval:', this._config.maxAge / 2);
      
      // Update state
      this._discovering = true;
      
      // Emit event
      this.onDiscoveryStarted.emit();
      console.log('[DeviceDiscoveryModel] Discovery started successfully');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error in startDiscovery:', error);
      throw error;
    }
  }
  
  /**
   * Internal method to stop discovery without necessarily releasing the socket
   * Used when handling socket closure events
   */
  private _stopDiscoveryInternal(releaseSocket: boolean = true): void {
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
    
    // Clear socket reference (don't close it here - QuicModel manages that)
    this._discoverySocket = null;
    
    // Update state
    this._discovering = false;
    
    // Emit event
    this.onDiscoveryStopped.emit();
    
    // Optionally release the socket
    if (releaseSocket && this._quicModel) {
      // This is handled asynchronously but we don't need to wait for it
      this._quicModel.releaseDiscoverySocket(DeviceDiscoveryModel.SOCKET_USER_ID)
        .catch(error => {
          console.error('[DeviceDiscoveryModel] Error releasing discovery socket:', error);
        });
    }
  }

  /**
   * Stop the discovery process
   */
  public async stopDiscovery(): Promise<void> {
    debug('Stopping discovery');
    console.log('[DeviceDiscoveryModel] Stopping discovery');
    
    try {
      this._stopDiscoveryInternal(true);
      console.log('[DeviceDiscoveryModel] Discovery stopped successfully');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error stopping discovery:', error);
      throw error;
    }
  }
  
  /**
   * Shutdown the model
   * Cleans up resources and releases references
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
      
      // Release socket if QuicModel is available (it will handle closing)
      if (this._quicModel) {
        try {
          await this._quicModel.releaseDiscoverySocket(DeviceDiscoveryModel.SOCKET_USER_ID);
        } catch (error) {
          debug('Error releasing discovery socket: %o', error);
          const err = error instanceof Error ? error : new Error(`Failed to release discovery socket: ${String(error)}`);
          this.onError.emit(err);
          // Don't throw here to allow continued cleanup
        }
      }
      
      // Clear model references
      this._quicModel = null;
      this._discoverySocket = null;
      
      // Clear device list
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
   * Handle a discovery response
   */
  private handleDiscoveryResponse(data: Buffer, rinfo: UdpRemoteInfo): void {
    // Enhanced logging to show all incoming packets
    const dataStr = data.toString('utf8').substring(0, 100); // First 100 chars for logging
    debug('Received UDP packet from %s:%d - Size: %d bytes, Content: %s%s', 
      rinfo.address, rinfo.port, data.length, 
      dataStr, dataStr.length >= 100 ? '...' : '');
    
    // Basic packet inspection
    let isJson = false;
    let parsedMessage = null;
    
    try {
      // Try to parse as JSON
      parsedMessage = JSON.parse(data.toString());
      isJson = true;
      debug('Successfully parsed packet as JSON: %o', parsedMessage);
    } catch (jsonError) {
      // Not valid JSON, check if it's a binary format packet
      debug('Packet is not valid JSON: %s', (jsonError as Error).message);
      
      // Check if it might be a binary format ESP32 discovery packet
      if (data.length > 16 && data.toString('utf8', 0, 16) === 'ONECORE_DISCOVERY') {
        debug('Detected binary ESP32 discovery packet');
        
        // Extract ESP32 data from the binary format
        // Format per src/platform/discovery.ts: "ONECORE_DISCOVERY" + version byte (1) + MAC address (6 bytes)
        try {
          const version = data[16]; // Version byte after header
          const macBytes = data.slice(17, 23); // Next 6 bytes are MAC
          const macAddress = Array.from(macBytes).map(b => b.toString(16).padStart(2, '0')).join(':');
          
          // Create a synthetic deviceId from the MAC address
          parsedMessage = {
            deviceId: `esp32_${macAddress.replace(/:/g, '')}`,
            deviceType: 'esp32',
            name: `ESP32-${macAddress.slice(-8).replace(':', '')}`,
            capabilities: 1 // Basic transfer capability
          };
          
          debug('Parsed binary ESP32 packet: %o', parsedMessage);
        } catch (binaryError) {
          debug('Failed to parse binary ESP32 packet: %s', (binaryError as Error).message);
        }
      }
    }
    
    // Stop processing if we couldn't parse the message
    if (!parsedMessage) {
      return;
    }
    
    // Check if this is a valid device response
    if (!parsedMessage.deviceId) {
      debug('Ignoring message without deviceId');
      return;
    }
    
    // Filter out our own discovery packets
    if (parsedMessage.deviceId === this._config.deviceId) {
      debug('Ignoring our own discovery packet from deviceId: %s', parsedMessage.deviceId);
      return;
    }
    
    // Create or update device
    const device: Device = {
      id: parsedMessage.deviceId,
      name: parsedMessage.name || `Device-${parsedMessage.deviceId.slice(0, 8)}`,
      type: parsedMessage.type || parsedMessage.deviceType || 'unknown',
      capabilities: this.decodeCapabilities(parsedMessage.capabilities || 0),
      address: rinfo.address,
      port: rinfo.port,
      hasValidCredential: parsedMessage.hasValidCredential || false,
      hasValidFirmware: parsedMessage.hasValidFirmware || false,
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
  } catch (error: unknown) {
    debug('Error handling discovery response: %o', error);
    
    // Emit error event using OEvent
    const err = error instanceof Error ? error : new Error(`Error handling discovery response: ${String(error)}`);
    this.onError.emit(err);
    
    // We don't throw here because we want to continue listening for other responses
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
    try {
      if (!this._discoverySocket) {
        console.error('[DeviceDiscoveryModel] Error: Cannot send discovery request - socket is not available');
        return;
      }

      // Create discovery data
      const discoveryData = this.createDiscoveryData();
      
      // Convert to JSON string
      const jsonData = JSON.stringify(discoveryData);
      
      // Create buffer from JSON string
      const buffer = Buffer.from(jsonData);
      
      // Send to broadcast address using 3-parameter pattern
      await this._discoverySocket.send(
        buffer,
        this._config.discoveryPort,
        '255.255.255.255'  // Always use broadcast address
      );
      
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