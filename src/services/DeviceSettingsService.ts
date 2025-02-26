import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceSettingsGroup, ESP32DeviceSettings } from '@src/types/device';

/**
 * Device settings service
 * Provides methods for managing device settings
 */
export class DeviceSettingsService {
  private settings: DeviceSettingsGroup;
  private saveCallback: (settings: DeviceSettingsGroup) => Promise<void>;
  
  // Event emitters
  public readonly onDeviceAdded = new OEvent<(deviceId: string, device: ESP32DeviceSettings) => void>();
  public readonly onDeviceUpdated = new OEvent<(deviceId: string, device: ESP32DeviceSettings) => void>();
  public readonly onDeviceRemoved = new OEvent<(deviceId: string) => void>();
  public readonly onSettingsChanged = new OEvent<(settings: DeviceSettingsGroup) => void>();

  /**
   * Create a new DeviceSettingsService
   * @param initialSettings Initial device settings
   * @param saveCallback Callback to save settings
   */
  constructor(
    initialSettings: DeviceSettingsGroup,
    saveCallback: (settings: DeviceSettingsGroup) => Promise<void>
  ) {
    this.settings = initialSettings;
    this.saveCallback = saveCallback;
  }

  /**
   * Handle settings change event
   */
  private async handleSettingsChange(): Promise<void> {
    this.onSettingsChanged.emit(this.settings);
    
    // Save settings when they change
    try {
      await this.saveSettings();
    } catch (error) {
      console.error('[DeviceSettingsService] Failed to save settings:', error);
    }
  }

  /**
   * Save settings to persistent storage
   */
  private async saveSettings(): Promise<void> {
    try {
      await this.saveCallback(this.settings);
    } catch (error) {
      console.error('[DeviceSettingsService] Failed to save settings:', error);
      throw error;
    }
  }

  /**
   * Get all device settings
   */
  public getSettings(): DeviceSettingsGroup {
    return this.settings;
  }

  /**
   * Update device settings
   * @param settings Partial device settings
   */
  public async updateSettings(settings: Partial<DeviceSettingsGroup>): Promise<void> {
    this.settings = {
      ...this.settings,
      ...settings
    };
    
    await this.handleSettingsChange();
  }

  /**
   * Get all devices
   */
  public getDevices(): Record<string, ESP32DeviceSettings> {
    return this.settings.devices;
  }

  /**
   * Get a device by ID
   * @param deviceId Device ID
   */
  public getDevice(deviceId: string): ESP32DeviceSettings | undefined {
    return this.getDevices()[deviceId];
  }

  /**
   * Add a device
   * @param device Device settings
   */
  public async addDevice(device: ESP32DeviceSettings): Promise<void> {
    this.settings.devices[device.id] = device;
    await this.handleSettingsChange();
    this.onDeviceAdded.emit(device.id, device);
  }

  /**
   * Update a device
   * @param deviceId Device ID
   * @param device Device settings
   */
  public async updateDevice(deviceId: string, device: Partial<ESP32DeviceSettings>): Promise<void> {
    const existingDevice = this.settings.devices[deviceId];
    
    if (!existingDevice) {
      throw new Error(`Device ${deviceId} not found`);
    }

    this.settings.devices[deviceId] = {
      ...existingDevice,
      ...device
    };

    await this.handleSettingsChange();
    this.onDeviceUpdated.emit(deviceId, this.settings.devices[deviceId]);
  }

  /**
   * Remove a device
   * @param deviceId Device ID
   */
  public async removeDevice(deviceId: string): Promise<void> {
    if (!this.settings.devices[deviceId]) {
      throw new Error(`Device ${deviceId} not found`);
    }

    delete this.settings.devices[deviceId];
    await this.handleSettingsChange();
    this.onDeviceRemoved.emit(deviceId);
  }

  /**
   * Enable/disable device discovery
   * @param enabled Whether discovery is enabled
   */
  public async setDiscoveryEnabled(enabled: boolean): Promise<void> {
    this.settings.discoveryEnabled = enabled;
    await this.handleSettingsChange();
  }

  /**
   * Set discovery port
   * @param port Discovery port
   */
  public async setDiscoveryPort(port: number): Promise<void> {
    this.settings.discoveryPort = port;
    await this.handleSettingsChange();
  }

  /**
   * Enable/disable auto-connect
   * @param enabled Whether auto-connect is enabled
   */
  public async setAutoConnect(enabled: boolean): Promise<void> {
    this.settings.autoConnect = enabled;
    await this.handleSettingsChange();
  }

  /**
   * Enable/disable adding only connected devices
   * @param enabled Whether to add only connected devices
   */
  public async setAddOnlyConnectedDevices(enabled: boolean): Promise<void> {
    this.settings.addOnlyConnectedDevices = enabled;
    await this.handleSettingsChange();
  }

  /**
   * Associate a device with a person
   * @param deviceId Device ID
   * @param personId Person ID
   */
  public async associateDeviceWithPerson(deviceId: string, personId: SHA256IdHash<Person>): Promise<void> {
    const device = this.getDevice(deviceId);
    
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    await this.updateDevice(deviceId, {
      personId
    });
  }

  /**
   * Disassociate a device from a person
   * @param deviceId Device ID
   */
  public async disassociateDeviceFromPerson(deviceId: string): Promise<void> {
    const device = this.getDevice(deviceId);
    
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    await this.updateDevice(deviceId, {
      personId: undefined
    });
  }

  /**
   * Get devices associated with a person
   * @param personId Person ID
   */
  public getDevicesForPerson(personId: SHA256IdHash<Person>): ESP32DeviceSettings[] {
    const devices = this.getDevices();
    return Object.values(devices).filter(device => device.personId === personId);
  }
} 