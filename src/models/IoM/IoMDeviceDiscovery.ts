import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceQuicConfig } from '@src/recipes/device';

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
 * IoM device interface
 */
export interface IoMDevice {
  id: SHA256IdHash<Person>;
  name: string;
  type: string;
  capabilities: DeviceCapability[];
  address: string;
  port: number;
  hasValidCredential: boolean;
  hasValidFirmware: boolean;
  lastSeen: number;
}

/**
 * IoM device discovery manager
 * Handles device discovery using QUIC transport
 */
export class IoMDeviceDiscovery {
  private readonly config: DeviceQuicConfig;
  private isDiscovering = false;
  private readonly peers = new Map<string, IoMDevice>();
  private discoveryInterval: number | null = null;

  // Event emitters
  public readonly onDeviceDiscovered = new OEvent<(device: IoMDevice) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: IoMDevice) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  constructor(config: DeviceQuicConfig) {
    this.config = config;
  }

  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    if (this.isDiscovering) return;

    try {
      // Start listening for device broadcasts
      await this.startListening();

      // Start discovery broadcast interval
      this.discoveryInterval = setInterval(() => {
        this.broadcastDiscovery().catch((error) => {
          console.error('[IoMDeviceDiscovery] Failed to broadcast discovery:', error);
          this.onError.emit(error instanceof Error ? error : new Error('Failed to broadcast discovery'));
        });

        // Check for lost devices (not seen in last 15 seconds)
        const now = Date.now();
        for (const [deviceId, device] of this.peers.entries()) {
          if (now - device.lastSeen > 15000) {
            this.peers.delete(deviceId);
            this.onDeviceLost.emit(deviceId);
          }
        }
      }, 5000); // Match ESP32 firmware's 5-second interval

      this.isDiscovering = true;

    } catch (error) {
      console.error('[IoMDeviceDiscovery] Failed to start discovery:', error);
      this.onError.emit(error instanceof Error ? error : new Error('Failed to start discovery'));
    }
  }

  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    if (!this.isDiscovering) return;

    try {
      // Stop discovery broadcast interval
      if (this.discoveryInterval) {
        clearInterval(this.discoveryInterval);
        this.discoveryInterval = null;
      }

      // Stop listening
      await this.stopListening();

      // Clear peers
      this.peers.clear();
      this.isDiscovering = false;

    } catch (error) {
      console.error('[IoMDeviceDiscovery] Failed to stop discovery:', error);
      this.onError.emit(error instanceof Error ? error : new Error('Failed to stop discovery'));
    }
  }

  /**
   * Get all discovered devices
   */
  public getDiscoveredDevices(): IoMDevice[] {
    return Array.from(this.peers.values());
  }

  /**
   * Get device by ID
   */
  public getDeviceById(deviceId: string): IoMDevice | undefined {
    return this.peers.get(deviceId);
  }

  /**
   * Start listening for device broadcasts
   */
  private async startListening(): Promise<void> {
    // Implementation depends on platform-specific QUIC transport
    // This will be provided by the platform adapter
  }

  /**
   * Stop listening for device broadcasts
   */
  private async stopListening(): Promise<void> {
    // Implementation depends on platform-specific QUIC transport
    // This will be provided by the platform adapter
  }

  /**
   * Broadcast discovery request
   */
  private async broadcastDiscovery(): Promise<void> {
    // Implementation depends on platform-specific QUIC transport
    // This will be provided by the platform adapter
  }

  /**
   * Handle discovered device
   */
  protected handleDiscoveredDevice(device: IoMDevice): void {
    const existing = this.peers.get(device.id);
    if (existing) {
      // Update existing device
      this.peers.set(device.id, {
        ...existing,
        ...device,
        lastSeen: Date.now()
      });
      this.onDeviceUpdated.emit(device);
    } else {
      // Add new device
      this.peers.set(device.id, {
        ...device,
        lastSeen: Date.now()
      });
      this.onDeviceDiscovered.emit(device);
    }
  }
} 