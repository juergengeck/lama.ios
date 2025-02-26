import { DeviceDiscoveryManager, Device } from '@src/models/device/DeviceDiscoveryManager';
import { DeviceSettingsService } from './DeviceSettingsService';
import type { ESP32DeviceSettings } from '@src/types/device';

/**
 * Service that connects the device discovery manager with the settings service
 * Ensures that devices are only added to settings based on the addOnlyConnectedDevices setting
 */
export class DeviceDiscoveryService {
  private readonly discoveryManager: DeviceDiscoveryManager;
  private readonly settingsService: DeviceSettingsService;
  private readonly connectedDevices = new Set<string>();
  private eventHandlers: Array<() => void> = [];

  /**
   * Create a new DeviceDiscoveryService
   * @param discoveryManager Device discovery manager
   * @param settingsService Device settings service
   */
  constructor(
    discoveryManager: DeviceDiscoveryManager,
    settingsService: DeviceSettingsService
  ) {
    this.discoveryManager = discoveryManager;
    this.settingsService = settingsService;

    // Set up event handlers
    this.setupEventHandlers();
  }

  /**
   * Set up event handlers for device discovery events
   */
  private setupEventHandlers(): void {
    // Handle device discovered
    const disconnectDiscovered = this.discoveryManager.onDeviceDiscovered.listen((device) => {
      this.handleDeviceDiscovered(device);
    });
    
    // Handle device updated
    const disconnectUpdated = this.discoveryManager.onDeviceUpdated.listen((device) => {
      this.handleDeviceUpdated(device);
    });
    
    // Handle device lost
    const disconnectLost = this.discoveryManager.onDeviceLost.listen((deviceId) => {
      this.handleDeviceLost(deviceId);
    });
    
    // Store disconnect functions to clean up later
    this.eventHandlers.push(disconnectDiscovered, disconnectUpdated, disconnectLost);
  }

  /**
   * Handle device discovered event
   */
  private handleDeviceDiscovered(device: Device): void {
    const settings = this.settingsService.getSettings();
    const addOnlyConnectedDevices = settings.addOnlyConnectedDevices ?? false;
    
    // If addOnlyConnectedDevices is false, add the device to settings
    // Otherwise, only add if the device is connected
    if (!addOnlyConnectedDevices) {
      this.addDeviceToSettings(device);
    }
  }

  /**
   * Handle device updated event
   */
  private handleDeviceUpdated(device: Device): void {
    const existingDevice = this.settingsService.getDevice(device.id);
    if (existingDevice) {
      // Update device in settings if it already exists
      this.settingsService.updateDevice(device.id, {
        name: device.name,
        lastConnected: Date.now()
      });
    } else {
      // If device is connected but not in settings, add it
      if (this.connectedDevices.has(device.id)) {
        this.addDeviceToSettings(device);
      }
    }
  }

  /**
   * Handle device lost event
   */
  private handleDeviceLost(deviceId: string): void {
    // Remove from connected devices set
    this.connectedDevices.delete(deviceId);
    
    // Note: We don't remove the device from settings when it's lost
    // as it might reconnect later
  }

  /**
   * Add a device to settings
   */
  private addDeviceToSettings(device: Device): void {
    const settings = this.settingsService.getSettings();
    
    const deviceSettings: ESP32DeviceSettings = {
      id: device.id,
      name: device.name,
      enabled: true,
      autoConnect: false,
      quicConfig: {
        port: device.port,
        host: device.address,
        secure: false
      },
      dataPresentation: settings.defaultDataPresentation,
      lastConnected: Date.now()
    };
    
    this.settingsService.addDevice(deviceSettings);
  }

  /**
   * Connect to a device
   */
  public async connectToDevice(deviceId: string): Promise<void> {
    await this.discoveryManager.connectToDevice(deviceId);
    this.connectedDevices.add(deviceId);
    
    // Always add connected devices to settings
    const device = this.discoveryManager.getDevice(deviceId);
    if (device) {
      this.addDeviceToSettings(device);
    }
  }

  /**
   * Disconnect from a device
   */
  public async disconnectFromDevice(deviceId: string): Promise<void> {
    await this.discoveryManager.disconnectFromDevice(deviceId);
    this.connectedDevices.delete(deviceId);
  }

  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    await this.discoveryManager.startDiscovery();
  }

  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    await this.discoveryManager.stopDiscovery();
  }

  /**
   * Clean up event handlers
   */
  public dispose(): void {
    // Call all disconnect functions
    for (const disconnect of this.eventHandlers) {
      disconnect();
    }
    this.eventHandlers = [];
  }
} 