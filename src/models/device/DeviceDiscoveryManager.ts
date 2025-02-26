import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceQuicConfig } from '@src/recipes/device';
import { getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicModel } from '../quic';

interface QuicPeer {
  deviceId: string;
  address: string;
  port: number;
  capabilities: number;
}

interface QuicEvents {
  'peer:discovered': (peer: QuicPeer) => void;
  'peer:lost': (deviceId: string) => void;
  'error': (error: Error) => void;
}

declare module '@refinio/one.core/lib/system/quic-transport.js' {
  interface QuicTransport {
    on<K extends keyof QuicEvents>(event: K, listener: QuicEvents[K]): this;
    off<K extends keyof QuicEvents>(event: K, listener: QuicEvents[K]): this;
    start(): Promise<void>;
    stop(): Promise<void>;
    setConfig(config: DeviceQuicConfig): void;
    listen(config: DeviceQuicConfig): Promise<void>;
    config: DeviceQuicConfig | null;
  }
}

/**
 * Device capabilities flags
 */
export enum DeviceCapability {
  BasicTransfer = 0x01,
  Security = 0x02,
  FirmwareValidation = 0x04,
  LargePackets = 0x08,
  MultipleStreams = 0x10,
  Compression = 0x20
}

/**
 * Device interface
 */
export interface Device {
  id: string;  // Device-specific ID (not an IoM ID)
  name: string;
  type: string;
  capabilities: DeviceCapability[];
  address: string;
  port: number;
  hasValidCredential: boolean;
  hasValidFirmware: boolean;
  lastSeen: number;
  personId?: SHA256IdHash<Person>;  // Optional IoM person ID if device is paired
}

/**
 * Device discovery manager
 * Handles ESP32 device discovery using QUIC transport
 * This is separate from IoM (Internet of Me) functionality
 */
export class DeviceDiscoveryManager {
  private readonly config: DeviceQuicConfig;
  private isDiscovering = false;
  private readonly peers = new Map<string, Device>();
  private discoveryInterval: number | null = null;
  private discoveryStartTime: number = 0;
  private transport: QuicTransport | undefined;
  private quicModel: QuicModel | null = null;

  // Event emitters
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // Singleton instance
  private static instance: DeviceDiscoveryManager | null = null;

  /**
   * Get the singleton instance of DeviceDiscoveryManager
   * @returns DeviceDiscoveryManager instance
   */
  public static getInstance(): DeviceDiscoveryManager {
    if (!DeviceDiscoveryManager.instance) {
      // Create with default config
      DeviceDiscoveryManager.instance = new DeviceDiscoveryManager({
        discoveryPort: 49497,
        host: '0.0.0.0',
        maxDatagramSize: 1500
      });
    }
    return DeviceDiscoveryManager.instance;
  }

  constructor(config: DeviceQuicConfig) {
    this.config = config;
    console.debug('[DeviceDiscovery] Initialized with config:', {
      discoveryPort: 49497,  // Always use port 49497
      host: config.host || '0.0.0.0',
      maxDatagramSize: config.maxDatagramSize || 1500
    });

    // We'll initialize QUIC transport when setQuicModel is called
    // or fall back to the old method if it's not called
  }

  /**
   * Set the QuicModel instance
   * This allows the DeviceDiscoveryManager to use the QuicModel for QUIC transport
   */
  public setQuicModel(quicModel: QuicModel): void {
    this.quicModel = quicModel;
    console.debug('[DeviceDiscovery] QuicModel set');
    
    // Initialize QUIC transport from the QuicModel
    try {
      this.transport = this.quicModel.quicTransport;
      this.transport.setConfig({
        discoveryPort: 49497,  // Always use port 49497
        host: this.config.host || '0.0.0.0',
        maxDatagramSize: this.config.maxDatagramSize || 1500
      });
      console.debug('[DeviceDiscovery] QUIC transport initialized from QuicModel');
    } catch (error) {
      console.warn('[DeviceDiscovery] Failed to get QUIC transport from QuicModel:', error);
      // We'll try the old method as a fallback
      this.initializeTransportLegacy();
    }
  }

  /**
   * Initialize QUIC transport using the legacy method
   * This is a fallback if QuicModel is not available
   */
  private initializeTransportLegacy(): void {
    try {
      this.transport = getQuicTransport();
      this.transport.setConfig({
        discoveryPort: 49497,  // Always use port 49497
        host: this.config.host || '0.0.0.0',
        maxDatagramSize: this.config.maxDatagramSize || 1500
      });
      console.debug('[DeviceDiscovery] QUIC transport initialized using legacy method');
    } catch (error) {
      console.warn('[DeviceDiscovery] QUIC transport not available:', error);
      // We'll handle this gracefully - discovery will be disabled
    }
  }

  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    if (this.isDiscovering) {
      return;
    }

    // If transport is not initialized and QuicModel is not set, try legacy method
    if (!this.transport && !this.quicModel) {
      this.initializeTransportLegacy();
    }

    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      this.isDiscovering = true;
      this.discoveryStartTime = Date.now();

      // Start listening for device broadcasts
      await this.startListening();

      // Set up discovery interval
      this.discoveryInterval = setInterval(() => {
        this.broadcastDiscoveryRequest().catch(error => {
          console.error('[DeviceDiscovery] Failed to broadcast discovery request:', error);
          this.onError.emit(error instanceof Error ? error : new Error(String(error)));
        });
      }, 5000) as unknown as number;

      // Initial discovery request
      await this.broadcastDiscoveryRequest();

      console.debug('[DeviceDiscovery] Discovery started');
    } catch (error) {
      this.isDiscovering = false;
      console.error('[DeviceDiscovery] Failed to start discovery:', error);
      throw error;
    }
  }

  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    if (!this.isDiscovering) {
      return;
    }

    try {
      // Clear discovery interval
      if (this.discoveryInterval !== null) {
        clearInterval(this.discoveryInterval);
        this.discoveryInterval = null;
      }

      // Stop listening
      await this.stopListening();

      this.isDiscovering = false;
      console.debug('[DeviceDiscovery] Discovery stopped');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to stop discovery:', error);
      throw error;
    }
  }

  /**
   * Get all discovered devices
   */
  public getDevices(): Device[] {
    return Array.from(this.peers.values());
  }

  /**
   * Get a specific device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this.peers.get(deviceId);
  }

  /**
   * Handle discovered device
   */
  private handleDiscoveredDevice(device: Device): void {
    const existingDevice = this.peers.get(device.id);

    if (existingDevice) {
      // Update existing device
      const updatedDevice = {
        ...existingDevice,
        address: device.address,
        port: device.port,
        capabilities: device.capabilities,
        lastSeen: Date.now()
      };

      this.peers.set(device.id, updatedDevice);
      this.onDeviceUpdated.emit(updatedDevice);
    } else {
      // New device
      this.peers.set(device.id, device);
      this.onDeviceDiscovered.emit(device);
    }
  }

  /**
   * Decode device capabilities
   */
  private decodeCapabilities(capabilitiesFlags: number): DeviceCapability[] {
    const capabilities: DeviceCapability[] = [];

    if (capabilitiesFlags & DeviceCapability.BasicTransfer) {
      capabilities.push(DeviceCapability.BasicTransfer);
    }

    if (capabilitiesFlags & DeviceCapability.Security) {
      capabilities.push(DeviceCapability.Security);
    }

    if (capabilitiesFlags & DeviceCapability.FirmwareValidation) {
      capabilities.push(DeviceCapability.FirmwareValidation);
    }

    if (capabilitiesFlags & DeviceCapability.LargePackets) {
      capabilities.push(DeviceCapability.LargePackets);
    }

    if (capabilitiesFlags & DeviceCapability.MultipleStreams) {
      capabilities.push(DeviceCapability.MultipleStreams);
    }

    if (capabilitiesFlags & DeviceCapability.Compression) {
      capabilities.push(DeviceCapability.Compression);
    }

    return capabilities;
  }

  /**
   * Start listening for device broadcasts
   */
  private async startListening(): Promise<void> {
    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      console.debug('[DeviceDiscovery] Starting QUIC listener with config:', {
        discoveryPort: 49497,  // Always use port 49497
        host: this.config.host || '0.0.0.0',
        maxDatagramSize: this.config.maxDatagramSize || 1500
      });

      // Start listening
      await this.transport.listen({
        port: 49497,  // Always use port 49497
        host: this.config.host || '0.0.0.0',
        maxDatagramSize: this.config.maxDatagramSize || 1500
      });

      // Get actual bound port from transport
      const boundPort = this.transport.config?.port;
      if (boundPort !== 49497) {
        console.debug('[DeviceDiscovery] Using fallback port:', {
          requestedPort: 49497,
          actualPort: boundPort
        });
      }

      // Set up event handlers
      this.transport.on('peer:discovered', (peer) => {
        const device: Device = {
          id: peer.deviceId,
          name: `ESP32-${peer.deviceId.slice(0, 8)}`,
          type: 'esp32',
          capabilities: this.decodeCapabilities(peer.capabilities),
          address: peer.address,
          port: peer.port,
          hasValidCredential: false,  // Will be updated during pairing
          hasValidFirmware: false,    // Will be updated during pairing
          lastSeen: Date.now()
        };
        this.handleDiscoveredDevice(device);
      });

      this.transport.on('peer:lost', (deviceId) => {
        this.onDeviceLost.emit(deviceId);
      });

      this.transport.on('error', (error) => {
        console.error('[DeviceDiscovery] Transport error:', {
          error: error instanceof Error ? error.message : error,
          stack: error instanceof Error ? error.stack : undefined
        });
        this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      });

      console.debug('[DeviceDiscovery] QUIC listener started successfully');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to start QUIC listener:', {
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
        config: this.config
      });
      throw error;
    }
  }

  /**
   * Stop listening for device broadcasts
   */
  private async stopListening(): Promise<void> {
    if (this.transport) {
      await this.transport.stop();
      this.transport = undefined;
    }
  }

  /**
   * Broadcast discovery request
   */
  private async broadcastDiscoveryRequest(): Promise<void> {
    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      // This would normally send a discovery request
      // But we're just simulating it for now
      console.debug('[DeviceDiscovery] Broadcasting discovery request');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to broadcast discovery request:', error);
      throw error;
    }
  }

  /**
   * Connect to a device
   */
  public async connectToDevice(deviceId: string): Promise<void> {
    const device = this.peers.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      console.debug('[DeviceDiscovery] Connecting to device:', {
        deviceId,
        address: device.address,
        port: device.port
      });

      // This would normally connect to the device
      // But we're just simulating it for now
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to connect to device:', {
        deviceId,
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Disconnect from a device
   */
  public async disconnectFromDevice(deviceId: string): Promise<void> {
    const device = this.peers.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    try {
      console.debug('[DeviceDiscovery] Disconnecting from device:', {
        deviceId
      });

      // This would normally disconnect from the device
      // But we're just simulating it for now
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to disconnect from device:', {
        deviceId,
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }
} 