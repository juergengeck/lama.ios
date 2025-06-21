/**
 * Discovery Protocol Implementation
 * 
 * Handles device discovery and peer communication over UDP.
 */

import { IQuicTransport, DeviceIdentityCredential, VCPresentationMessage, NetworkServiceType, QuicTransportOptions, Device, DiscoveryMessage } from '../interfaces';
import { UdpModel, UdpRemoteInfo } from '../UdpModel';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import Debug from 'debug';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:discovery:protocol');

// Force enable debug for troubleshooting
debug.enabled = true;

/**
 * Discovery protocol configuration
 */
export interface DiscoveryConfig {
  // Device information
  deviceId: string;
  deviceName: string;
  deviceType: string;
  capabilities: string[];
  version: string;
  
  // Network configuration
  discoveryPort: number;
  discoveryInterval: number;
  maxAge: number;
  broadcastAddress: string;
}

/**
 * Discovery Protocol
 * 
 * Implements device discovery using the transport interface
 */
export class DiscoveryProtocol {
  // Transport layer
  private transport: IQuicTransport;
  private wasTransportProvided: boolean; // New flag
  
  // Discovery state
  private discovering: boolean = false;
  private discoveryTimer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;
  
  // Device registry
  private devices: Map<string, Device> = new Map();
  
  // Events
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  
  // Discovery configuration
  private config: DiscoveryConfig;
  
  /**
   * Create a discovery protocol instance
   */
  constructor(
    configOptions: Partial<DiscoveryConfig>,
    transport?: IQuicTransport // Optional transport
  ) {
    // Create config by combining defaults with provided options
    const defaultConfig: Partial<DiscoveryConfig> = {
      discoveryPort: 49497,
      discoveryInterval: 5000,
      maxAge: 30000,
      broadcastAddress: '255.255.255.255'
    };
    
    // Merge defaults with provided options
    this.config = { ...defaultConfig, ...configOptions } as DiscoveryConfig;
    
    // Use provided transport or create a new one
    if (transport) {
      this.transport = transport;
      this.wasTransportProvided = true;
    } else {
      // Lazy load ExpoQuicTransport to avoid platform mismatch errors
      this.transport = null as any; // Will be created lazily in init()
      this.wasTransportProvided = false;
    }
    
    debug('Created DiscoveryProtocol with config:', this.config, `Transport provided: ${this.wasTransportProvided}`);
  }
  
  /**
   * Create a fresh transport with proper error handling and diagnostics
   * This method is used to create or recreate the transport when needed
   * @param options Transport options to use
   * @param retryCount Current retry count (for internal use)
   * @returns true if successful, false otherwise
   */
  private async createFreshTransport(options?: QuicTransportOptions, retryCount = 0): Promise<boolean> {
    // If transport was externally provided, this method should not be creating new ones.
    if (this.wasTransportProvided) {
      console.warn('[DiscoveryProtocol] createFreshTransport called, but transport was externally provided. Aborting fresh transport creation.');
      return false; 
    }
    
    // Maximum number of retries
    const MAX_RETRIES = 1; // Only one retry to avoid infinite loops
    
    try {
      console.log(`[DiscoveryProtocol] Creating fresh transport (retry ${retryCount}/${MAX_RETRIES})...`);
      
      // Create new transport instance (lazy load to avoid platform mismatch)
      const { ExpoQuicTransport } = await import('@refinio/one.core/lib/system/expo/quic-transport');
      this.transport = new ExpoQuicTransport() as IQuicTransport;
      
      // Initialize the transport
      await this.transport.init();
      
      // Re-register handlers
      this.transport.addService(NetworkServiceType.DISCOVERY_SERVICE, this.handleDiscoveryMessage.bind(this));
      
      this.transport.on('message', (data, rinfo, serviceType) => {
        console.log(`[DiscoveryProtocol] Received unhandled message: serviceType=${serviceType}, from=${rinfo.address}:${rinfo.port}, size=${data.length}`);
      });
      
      this.transport.on('error', (error) => {
        debug('Transport error:', error);
        console.error(`[DiscoveryProtocol] Transport error:`, error);
        this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      });
      
      console.log(`[DiscoveryProtocol] Fresh transport created and initialized successfully`);
      return true;
    } catch (error: any) {
      console.error(`[DiscoveryProtocol] Error creating fresh transport:`, error);
      
      // If we haven't exceeded the maximum number of retries, try with a different port
      if (retryCount < MAX_RETRIES) {
        const newPort = this.config.discoveryPort + 1 + retryCount;
        console.log(`[DiscoveryProtocol] Retrying with port ${newPort}...`);
        
        // Update config to use new port
        this.config.discoveryPort = newPort;
        
        // Retry with new port
        return this.createFreshTransport({
          port: newPort,
          host: '0.0.0.0'
        }, retryCount + 1);
      }
      
      return false;
    }
  }

  /**
   * Initialize the discovery protocol
   */
  public async init(): Promise<boolean> {
    debug('Initializing discovery protocol');
    console.log(`[DiscoveryProtocol] Initializing with config: port=${this.config.discoveryPort}, broadcastAddress=${this.config.broadcastAddress}`);
    
    try {
      // Create transport if it was not provided externally
      if (!this.transport && !this.wasTransportProvided) {
        debug('Creating transport instance');
        const { ExpoQuicTransport } = await import('@refinio/one.core/lib/system/expo/quic-transport');
        this.transport = new ExpoQuicTransport() as IQuicTransport;
      }
      
      // Initialize transport if needed
      if (!this.transport.isInitialized()) {
        debug('Transport not initialized, initializing now');
        console.log('[DiscoveryProtocol] Transport not initialized, initializing now');
        
        const initOptions: QuicTransportOptions = {
          port: this.config.discoveryPort,
          host: '0.0.0.0' // Force binding to all interfaces
        };
        
        console.log(`[DiscoveryProtocol] Initializing transport with options: port=${initOptions.port}, host=${initOptions.host}`);
        
        try {
          await this.transport.init(initOptions);
          console.log('[DiscoveryProtocol] Transport initialized successfully');
        } catch (transportError: any) {
          console.error('[DiscoveryProtocol] Failed to initialize transport:', transportError);

          // If transport was provided externally, don't try to fix it here.
          // Let the error propagate for the external manager to handle.
          if (this.wasTransportProvided) {
            console.error('[DiscoveryProtocol] External transport failed to initialize or is already in a failed state. Propagating error.');
            // Emit an error and throw to signal failure to the caller (DeviceDiscoveryModel)
            const err = new Error(`Externally provided transport failed to initialize: ${transportError.message || String(transportError)}`);
            this.onError.emit(err);
            throw err;
          }
          
          // Original logic for internally managed transport:
          if (transportError.message && (
              transportError.message.includes('Socket not found') || 
              transportError.message.includes('bind') || 
              transportError.message.includes('socket')
          )) {
            console.error('[DiscoveryProtocol] Socket-related error detected during initialization');
            
            // Try creating a fresh transport as a last resort
            console.log('[DiscoveryProtocol] Attempting to create a fresh transport...');
            const freshTransportSuccess = await this.createFreshTransport(initOptions);
            
            if (freshTransportSuccess) {
              console.log('[DiscoveryProtocol] Fresh transport created successfully');
              // Continue with initialization
            } else {
              throw new Error(`Failed to initialize transport after retry: ${transportError.message || String(transportError)}`);
            }
          } else {
            throw new Error(`Failed to initialize transport: ${transportError.message || String(transportError)}`);
          }
        }
      } else {
        console.log('[DiscoveryProtocol] Transport already initialized');
      }
      
      // Register discovery service handler
      console.log(`[DiscoveryProtocol] Registering discovery service handler for service type ${NetworkServiceType.DISCOVERY_SERVICE}`);
      this.transport.addService(NetworkServiceType.DISCOVERY_SERVICE, this.handleDiscoveryMessage.bind(this));
      
      // Register error handler
      this.transport.on('error', (error) => {
        debug('Transport error:', error);
        console.error(`[DiscoveryProtocol] Transport error:`, error);
        this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      });
      
      debug('Discovery protocol initialized successfully');
      console.log('[DiscoveryProtocol] Discovery protocol initialized successfully');
      return true;
    } catch (error) {
      debug('Error initializing discovery protocol:', error);
      console.error('[DiscoveryProtocol] Error initializing discovery protocol:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }
  
  /**
   * Start discovery process
   */
  public async startDiscovery(): Promise<void> {
    if (this.discovering) {
      debug('Discovery already in progress');
      return;
    }
    
    debug('Starting discovery');
    this.discovering = true;
    
    // Start periodic discovery
    try {
      // Send initial discovery request
      await this.sendDiscoveryRequest();
      
      // Set up discovery and pruning intervals
      this.discoveryTimer = setInterval(async () => {
        try {
          await this.sendDiscoveryRequest();
        } catch (error) {
          debug('Error sending periodic discovery request:', error);
          this.onError.emit(error instanceof Error ? error : new Error(String(error)));
        }
      }, this.config.discoveryInterval);
      
      this.pruneTimer = setInterval(() => {
        this.pruneOldDevices();
      }, this.config.maxAge / 2);
      
      debug('Discovery started successfully');
    } catch (error) {
      debug('Error starting discovery:', error);
      this.stopDiscovery().catch(e => debug('Error stopping discovery after start failure:', e));
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }
  
  /**
   * Stop discovery process
   */
  public async stopDiscovery(): Promise<void> {
    if (!this.discovering) {
      debug('Discovery not in progress');
      return;
    }
    
    debug('Stopping discovery');
    
    // Clear timers
    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
      this.discoveryTimer = null;
    }
    
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    
    this.discovering = false;
    debug('Discovery stopped');
  }
  
  /**
   * Get all discovered devices
   */
  public getDevices(): Device[] {
    return Array.from(this.devices.values());
  }
  
  /**
   * Get a specific device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this.devices.get(deviceId);
  }
  
  /**
   * Send a discovery request
   */
  private async sendDiscoveryRequest(): Promise<void> {
    debug('Sending discovery request');
    console.log('[DiscoveryProtocol] Sending discovery request broadcast');
    
    try {
      // Create discovery message
      const message: DiscoveryMessage = {
        type: 'discovery_request',
        deviceId: this.config.deviceId,
        deviceName: this.config.deviceName,
        deviceType: this.config.deviceType,
        capabilities: this.config.capabilities,
        version: this.config.version,
        timestamp: Date.now()
      };
      
      // Serialize message - first byte is NetworkServiceType.DISCOVERY_SERVICE
      const packetBuffer = Buffer.concat([
        Buffer.from([NetworkServiceType.DISCOVERY_SERVICE]), // Service type byte
        Buffer.from(JSON.stringify(message))                // JSON payload
      ]);
      
      // Convert to Uint8Array for transport
      const packetUint8Array = new Uint8Array(packetBuffer);

      // Send to broadcast address
      await this.transport.send(packetUint8Array, this.config.broadcastAddress, this.config.discoveryPort);
      
      debug('Discovery request sent successfully');
    } catch (error) {
      console.error(`[DiscoveryProtocol] Error sending discovery request:`, error);
      debug('Error sending discovery request:', error);
      // Don't throw to avoid crashing discovery
    }
  }
  
  /**
   * Handle incoming discovery messages
   */
  private handleDiscoveryMessage(data: Uint8Array, rinfo: UdpRemoteInfo): void {
    debug(`Received discovery message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    console.log(`[DiscoveryProtocol] Processing message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    
    try {
      let jsonData: Uint8Array;
      
      // Check if the message starts with a service type byte
      if (data.length > 1 && data[0] === NetworkServiceType.DISCOVERY_SERVICE) {
        // Skip the service type byte and parse the JSON payload
        jsonData = data.slice(1);
        console.log(`[DiscoveryProtocol] Message has service type byte, parsing JSON payload (${jsonData.length} bytes)`);
      } else {
        // Try parsing the entire buffer as JSON (fallback for direct JSON)
        jsonData = data;
        console.log(`[DiscoveryProtocol] No service type byte, parsing entire buffer as JSON`);
      }
      
      // Parse message
      let message: DiscoveryMessage;
      try {
        const jsonString = new TextDecoder().decode(jsonData);
        console.log(`[DiscoveryProtocol] JSON string to parse: ${jsonString.substring(0, 100)}${jsonString.length > 100 ? '...' : ''}`);
        message = JSON.parse(jsonString);
        console.log(`[DiscoveryProtocol] Successfully parsed message:`, message);
      } catch (parseError) {
        console.error(`[DiscoveryProtocol] JSON parse error:`, parseError);
        debug('JSON parse error:', parseError);
        return;
      }
      
      // Validate message
      if (!message.deviceId || !message.type) {
        console.warn(`[DiscoveryProtocol] Invalid discovery message - missing deviceId or type:`, message);
        debug('Invalid discovery message:', message);
        return;
      }
      
      console.log(`[DiscoveryProtocol] Valid ${message.type} from device ${message.deviceId}`);
      
      // Handle based on message type
      if (message.type === 'discovery_request') {
        this.handleDiscoveryRequest(message, rinfo).catch(err => {
          debug('Error handling discovery request:', err);
        });
      } else if (message.type === 'discovery_response') {
        this.handleDiscoveryResponse(message, rinfo);
      } else {
        console.warn(`[DiscoveryProtocol] Unknown discovery message type: ${message.type}`);
        debug(`Unknown discovery message type: ${message.type}`);
      }
    } catch (error) {
      console.error(`[DiscoveryProtocol] Error handling discovery message:`, error);
      debug('Error handling discovery message:', error);
    }
  }
  
  /**
   * Handle discovery request
   * Respond with device information
   */
  private async handleDiscoveryRequest(request: DiscoveryMessage, rinfo: UdpRemoteInfo): Promise<void> {
    // Don't respond to our own requests
    if (request.deviceId === this.config.deviceId) {
      debug(`Ignoring our own discovery request from ${rinfo.address}:${rinfo.port}`);
      return;
    }
    
    debug(`Handling discovery request from ${request.deviceId} (${rinfo.address}:${rinfo.port})`);
    
    try {
      // Create discovery response
      const response: DiscoveryMessage = {
        type: 'discovery_response',
        deviceId: this.config.deviceId,
        deviceName: this.config.deviceName,
        deviceType: this.config.deviceType,
        capabilities: this.config.capabilities,
        version: this.config.version,
        timestamp: Date.now()
      };
      
      // Serialize message with service type byte
      const packetBuffer = Buffer.concat([
        Buffer.from([NetworkServiceType.DISCOVERY_SERVICE]), // First byte for service type
        Buffer.from(JSON.stringify(response))               // JSON payload
      ]);
      
      // Convert to Uint8Array for transport
      const packetUint8Array = new Uint8Array(packetBuffer);

      // Send response directly to requester
      await this.transport.send(packetUint8Array, rinfo.address, rinfo.port);
      
      debug(`Discovery response sent to ${rinfo.address}:${rinfo.port}`);
    } catch (error) {
      debug('Error sending discovery response:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }
  
  /**
   * Handle discovery response
   * Update device registry
   */
  private handleDiscoveryResponse(response: DiscoveryMessage, rinfo: UdpRemoteInfo): void {
    // Don't process our own responses
    if (response.deviceId === this.config.deviceId) {
      console.log(`[DiscoveryProtocol] Ignoring our own discovery response from ${rinfo.address}:${rinfo.port}`);
      return;
    }
    
    debug(`Handling discovery response from ${response.deviceId} (${rinfo.address}:${rinfo.port})`);
    console.log(`[DiscoveryProtocol] Received response from device ${response.deviceId} (${response.deviceName || 'Unknown'}) at ${rinfo.address}:${rinfo.port}`);
    
    // Create or update device
    const device: Device = {
      id: response.deviceId,
      name: response.deviceName || 'Unknown Device',
      type: response.deviceType || 'Unknown',
      address: rinfo.address,
      port: rinfo.port,
      lastSeen: Date.now(),
      capabilities: response.capabilities || []
    };
    
    // Check if device already exists
    const existingDevice = this.devices.get(device.id);
    
    if (existingDevice) {
      // Update existing device
      this.devices.set(device.id, {
        ...existingDevice,
        ...device,
        lastSeen: Date.now()
      });
      
      debug(`Updated device: ${device.id} (${device.name})`);
      console.log(`[DiscoveryProtocol] Updated existing device: ${device.id} (${device.name}), type=${device.type}, capabilities=${device.capabilities.join(',')}`);
      this.onDeviceUpdated.emit(this.devices.get(device.id)!);
    } else {
      // Add new device
      this.devices.set(device.id, device);
      
      debug(`Discovered new device: ${device.id} (${device.name})`);
      console.log(`[DiscoveryProtocol] Discovered NEW device: ${device.id} (${device.name}), type=${device.type}, capabilities=${device.capabilities.join(',')}`);
      this.onDeviceDiscovered.emit(device);
    }
  }
  
  /**
   * Remove devices that haven't been seen in a while
   */
  private pruneOldDevices(): void {
    const now = Date.now();
    const lostDevices: string[] = [];
    
    // Check each device - use Array.from to avoid iterator issues
    for (const [deviceId, device] of Array.from(this.devices.entries())) {
      if (now - device.lastSeen > this.config.maxAge) {
        debug(`Pruning device ${deviceId} (${device.name})`);
        this.devices.delete(deviceId);
        lostDevices.push(deviceId);
      }
    }
    
    // Emit events for lost devices
    for (const deviceId of lostDevices) {
      this.onDeviceLost.emit(deviceId);
    }
    
    if (lostDevices.length > 0) {
      debug(`Pruned ${lostDevices.length} stale devices`);
    }
  }
  
  /**
   * Shutdown discovery protocol
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down discovery protocol');
    
    // Stop discovery
    await this.stopDiscovery();
    
    // Clear device list
    this.devices.clear();
    
    // Close transport
    try {
      await this.transport.close();
    } catch (error) {
      debug('Error closing transport during shutdown:', error);
    }
    
    debug('Discovery protocol shutdown complete');
  }
} 