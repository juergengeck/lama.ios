/**
 * Discovery Protocol Implementation
 * 
 * Implements device discovery using the transport interface.
 * This is the proper place for discovery functionality, not in the transport.
 */

import { IQuicTransport, QuicTransportOptions, Device, DiscoveryMessage, NetworkServiceType } from '../interfaces';
import { QuicTransport } from '../transport/QuicTransport';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { UdpRemoteInfo } from '../UdpModel';
import { Buffer } from 'buffer';
import Debug from 'debug';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:discovery:protocol');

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
    transport?: IQuicTransport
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
    this.transport = transport || new QuicTransport({
      port: this.config.discoveryPort
    });
    
    debug('Created DiscoveryProtocol with config:', this.config);
  }
  
  /**
   * Initialize the discovery protocol
   */
  public async init(): Promise<boolean> {
    debug('Initializing discovery protocol');
    
    try {
      // The port conflict occurs when a transport is already initialized but we try to initialize it again
      // Since IQuicTransport doesn't expose an isInitialized() method, we'll use a safer approach
      
      // We'll attempt to initialize the transport with proper error handling
      console.log(`[DiscoveryProtocol] Initializing transport with port ${this.config.discoveryPort}`);
      
      try {
        // The transport's init() method should be idempotent and safely handle repeated calls
        // If it's already initialized, it should return true without attempting to rebind
        if (!await this.transport.init({
          port: this.config.discoveryPort
        })) {
          throw new Error('Failed to initialize transport');
        }
        console.log(`[DiscoveryProtocol] Transport successfully initialized for port ${this.config.discoveryPort}`);
      } catch (transportError) {
        // If we get a specific "address in use" error, the transport might already be initialized
        // This is especially important on iOS where rebinding can cause issues
        const errorMsg = String(transportError);
        if (errorMsg.includes('address in use') || errorMsg.includes('EADDRINUSE')) {
          console.warn(`[DiscoveryProtocol] Port ${this.config.discoveryPort} already in use, transport might already be initialized`);
          console.log(`[DiscoveryProtocol] Will proceed with service registration assuming transport is ready`);
          // We'll continue with service registration, assuming the transport is already set up
        } else {
          // For other errors, we should fail the initialization
          console.error(`[DiscoveryProtocol] Transport initialization failed:`, transportError);
          throw transportError;
        }
      }
      
      // Register discovery service handler using NetworkServiceType
      console.log(`[DiscoveryProtocol] Registering discovery service handler`);
      this.transport.addService(NetworkServiceType.DISCOVERY_SERVICE, this.handleDiscoveryMessage.bind(this));
      
      // Register error handler
      this.transport.on('error', (error) => {
        debug('Transport error:', error);
        this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      });
      
      debug('Discovery protocol initialized successfully');
      return true;
    } catch (error) {
      debug('Error initializing discovery protocol:', error);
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
      
      console.log(`[DiscoveryProtocol] Broadcast message details: deviceId=${message.deviceId}, deviceName=${message.deviceName}, deviceType=${message.deviceType}`);
      
      // Serialize message
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.DISCOVERY_SERVICE]), // Use NetworkServiceType.DISCOVERY_SERVICE
        Buffer.from(JSON.stringify(message))   // JSON payload
      ]);
      
      // Send to broadcast address
      await this.transport.send(packet, this.config.broadcastAddress, this.config.discoveryPort);
      
      console.log(`[DiscoveryProtocol] Discovery broadcast sent to ${this.config.broadcastAddress}:${this.config.discoveryPort}`);
      debug('Discovery request sent successfully');
    } catch (error) {
      console.error(`[DiscoveryProtocol] Error sending discovery request:`, error);
      debug('Error sending discovery request:', error);
      throw error;
    }
  }
  
  /**
   * Handle incoming discovery messages
   */
  private handleDiscoveryMessage(data: Buffer, rinfo: UdpRemoteInfo): void {
    debug(`Received discovery message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    console.log(`[DiscoveryProtocol] Received raw message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    
    try {
      // Parse message
      const message = JSON.parse(data.toString()) as DiscoveryMessage;
      
      // Validate message
      if (!message.deviceId || !message.type) {
        debug('Invalid discovery message:', message);
        console.warn(`[DiscoveryProtocol] Invalid discovery message received: missing deviceId or type`);
        return;
      }
      
      console.log(`[DiscoveryProtocol] Parsed message: type=${message.type}, deviceId=${message.deviceId}, deviceType=${message.deviceType || 'unknown'}`);
      
      // Handle based on message type
      if (message.type === 'discovery_request') {
        this.handleDiscoveryRequest(message, rinfo);
      } else if (message.type === 'discovery_response') {
        this.handleDiscoveryResponse(message, rinfo);
      } else {
        debug(`Unknown discovery message type: ${message.type}`);
      }
    } catch (error) {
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
      console.log(`[DiscoveryProtocol] Ignoring our own discovery request from ${rinfo.address}:${rinfo.port}`);
      return;
    }
    
    debug(`Handling discovery request from ${request.deviceId} (${rinfo.address}:${rinfo.port})`);
    console.log(`[DiscoveryProtocol] Handling discovery request from device ${request.deviceId} (${request.deviceName || 'Unknown'}) at ${rinfo.address}:${rinfo.port}`);
    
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
      
      // Serialize message
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.DISCOVERY_SERVICE]), // Use NetworkServiceType
        Buffer.from(JSON.stringify(response))  // JSON payload
      ]);
      
      console.log(`[DiscoveryProtocol] Sending direct response to ${rinfo.address}:${rinfo.port} with our details: deviceId=${response.deviceId}, name=${response.deviceName}`);
      
      // Send response directly to requester
      await this.transport.send(packet, rinfo.address, rinfo.port);
      
      console.log(`[DiscoveryProtocol] Discovery response sent successfully to ${rinfo.address}:${rinfo.port}`);
      debug(`Discovery response sent to ${rinfo.address}:${rinfo.port}`);
    } catch (error) {
      console.error(`[DiscoveryProtocol] Error sending discovery response to ${rinfo.address}:${rinfo.port}:`, error);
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
    
    // Check each device
    for (const [deviceId, device] of this.devices.entries()) {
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