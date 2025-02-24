import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceQuicConfig } from '@src/recipes/device';
import { getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';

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

  // Event emitters
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  constructor(config: DeviceQuicConfig) {
    this.config = config;
    console.debug('[DeviceDiscovery] Initialized with config:', {
      discoveryPort: 49497,  // Always use port 49497
      host: config.host || '0.0.0.0',
      maxDatagramSize: config.maxDatagramSize || 1500
    });

    // Initialize QUIC transport
    this.transport = getQuicTransport();
    this.transport.setConfig({
      discoveryPort: 49497,  // Always use port 49497
      host: config.host || '0.0.0.0',
      maxDatagramSize: config.maxDatagramSize || 1500
    });
  }

  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    if (this.isDiscovering) {
      console.debug('[DeviceDiscovery] Discovery already running');
      return;
    }

    try {
      this.discoveryStartTime = Date.now();
      console.debug('[DeviceDiscovery] Starting discovery process:', {
        startTime: new Date(this.discoveryStartTime).toISOString(),
        config: this.config
      });

      // Start listening for device broadcasts
      console.debug('[DeviceDiscovery] Starting QUIC listener...');
      await this.startListening();
      console.debug('[DeviceDiscovery] QUIC listener started successfully');

      // Start discovery broadcast interval
      this.discoveryInterval = setInterval(() => {
        const now = Date.now();
        const uptime = now - this.discoveryStartTime;
        
        console.debug('[DeviceDiscovery] Discovery heartbeat:', {
          uptime: `${Math.floor(uptime / 1000)}s`,
          activeDevices: this.peers.size,
          timestamp: new Date(now).toISOString()
        });

        this.broadcastDiscovery().catch((error) => {
          console.error('[DeviceDiscovery] Failed to broadcast discovery:', {
            error: error instanceof Error ? error.message : error,
            stack: error instanceof Error ? error.stack : undefined,
            timestamp: new Date().toISOString()
          });
          this.onError.emit(error instanceof Error ? error : new Error('Failed to broadcast discovery'));
        });

        // Check for lost devices (not seen in last 15 seconds)
        for (const [deviceId, device] of this.peers.entries()) {
          const lastSeenAgo = now - device.lastSeen;
          if (lastSeenAgo > 15000) {
            console.debug('[DeviceDiscovery] Device lost:', {
              deviceId,
              name: device.name,
              lastSeenAgo: `${Math.floor(lastSeenAgo / 1000)}s ago`,
              timestamp: new Date().toISOString()
            });
            this.peers.delete(deviceId);
            this.onDeviceLost.emit(deviceId);
          }
        }
      }, 5000); // Match ESP32 firmware's 5-second interval

      this.isDiscovering = true;
      console.debug('[DeviceDiscovery] Discovery process started successfully:', {
        interval: '5s',
        timestamp: new Date().toISOString()
      });

    } catch (error) {
      console.error('[DeviceDiscovery] Failed to start discovery:', {
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
        config: this.config,
        timestamp: new Date().toISOString()
      });
      this.onError.emit(error instanceof Error ? error : new Error('Failed to start discovery'));
    }
  }

  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    if (!this.isDiscovering) {
      console.debug('[DeviceDiscovery] Discovery not running');
      return;
    }

    try {
      console.debug('[DeviceDiscovery] Stopping discovery process...');

      // Stop discovery broadcast interval
      if (this.discoveryInterval) {
        clearInterval(this.discoveryInterval);
        this.discoveryInterval = null;
        console.debug('[DeviceDiscovery] Discovery broadcast interval stopped');
      }

      // Stop listening
      console.debug('[DeviceDiscovery] Stopping QUIC listener...');
      await this.stopListening();
      console.debug('[DeviceDiscovery] QUIC listener stopped successfully');

      // Clear peers
      const clearedDevices = this.peers.size;
      this.peers.clear();
      this.isDiscovering = false;

      const uptime = Date.now() - this.discoveryStartTime;
      console.debug('[DeviceDiscovery] Discovery process stopped:', {
        uptime: `${Math.floor(uptime / 1000)}s`,
        clearedDevices,
        timestamp: new Date().toISOString()
      });

    } catch (error) {
      console.error('[DeviceDiscovery] Failed to stop discovery:', {
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString()
      });
      this.onError.emit(error instanceof Error ? error : new Error('Failed to stop discovery'));
    }
  }

  /**
   * Get all discovered devices
   */
  public getDiscoveredDevices(): Device[] {
    const devices = Array.from(this.peers.values());
    console.debug('[DeviceDiscovery] Getting discovered devices:', {
      count: devices.length,
      devices: devices.map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        lastSeen: new Date(d.lastSeen).toISOString()
      }))
    });
    return devices;
  }

  /**
   * Get device by ID
   */
  public getDeviceById(deviceId: string): Device | undefined {
    const device = this.peers.get(deviceId);
    console.debug('[DeviceDiscovery] Getting device by ID:', {
      deviceId,
      found: !!device,
      device: device ? {
        name: device.name,
        type: device.type,
        lastSeen: new Date(device.lastSeen).toISOString()
      } : undefined
    });
    return device;
  }

  /**
   * Get devices by IoM person ID
   */
  public getDevicesByPersonId(personId: SHA256IdHash<Person>): Device[] {
    const devices = Array.from(this.peers.values()).filter(device => device.personId === personId);
    console.debug('[DeviceDiscovery] Getting devices by person ID:', {
      personId,
      count: devices.length,
      devices: devices.map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        lastSeen: new Date(d.lastSeen).toISOString()
      }))
    });
    return devices;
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
  private async broadcastDiscovery(): Promise<void> {
    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    // The transport handles broadcasting automatically
    // We don't need to do anything here
  }

  /**
   * Handle discovered device
   */
  protected handleDiscoveredDevice(device: Device): void {
    const existing = this.peers.get(device.id);
    const now = Date.now();

    if (existing) {
      // Update existing device
      console.debug('[DeviceDiscovery] Updating existing device:', {
        deviceId: device.id,
        name: device.name,
        type: device.type,
        lastSeen: new Date(existing.lastSeen).toISOString(),
        newLastSeen: new Date(now).toISOString(),
        changes: this.getDeviceChanges(existing, device)
      });

      const updatedDevice = {
        ...existing,
        ...device,
        lastSeen: now
      };
      this.peers.set(device.id, updatedDevice);
      this.onDeviceUpdated.emit(updatedDevice);
    } else {
      // Add new device
      console.debug('[DeviceDiscovery] New device discovered:', {
        deviceId: device.id,
        name: device.name,
        type: device.type,
        capabilities: device.capabilities,
        address: device.address,
        port: device.port,
        hasValidCredential: device.hasValidCredential,
        hasValidFirmware: device.hasValidFirmware,
        timestamp: new Date(now).toISOString()
      });

      const newDevice = {
        ...device,
        lastSeen: now
      };
      this.peers.set(device.id, newDevice);
      this.onDeviceDiscovered.emit(newDevice);
    }
  }

  /**
   * Helper to track device property changes
   */
  private getDeviceChanges(oldDevice: Device, newDevice: Device): Partial<Record<keyof Device, { old: unknown; new: unknown }>> {
    const changes: Partial<Record<keyof Device, { old: unknown; new: unknown }>> = {};
    
    (Object.keys(newDevice) as Array<keyof Device>).forEach(key => {
      if (key === 'lastSeen') return; // Skip lastSeen as it always changes
      if (JSON.stringify(oldDevice[key]) !== JSON.stringify(newDevice[key])) {
        changes[key] = {
          old: oldDevice[key],
          new: newDevice[key]
        };
      }
    });
    
    return changes;
  }

  /**
   * Helper to decode device capabilities from QUIC transport
   */
  private decodeCapabilities(capabilities: number): DeviceCapability[] {
    const result: DeviceCapability[] = [];
    Object.values(DeviceCapability).forEach(cap => {
      if (typeof cap === 'number' && (capabilities & cap)) {
        result.push(cap);
      }
    });
    return result;
  }
} 