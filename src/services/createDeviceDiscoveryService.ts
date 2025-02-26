import { DeviceDiscoveryManager } from '@src/models/device/DeviceDiscoveryManager';
import { DeviceSettingsService } from './DeviceSettingsService';
import { DeviceDiscoveryService } from './DeviceDiscoveryService';

/**
 * Create a device discovery service
 * @param discoveryManager Device discovery manager
 * @param settingsService Device settings service
 * @returns Device discovery service
 */
export function createDeviceDiscoveryService(
  discoveryManager: DeviceDiscoveryManager,
  settingsService: DeviceSettingsService
): DeviceDiscoveryService {
  return new DeviceDiscoveryService(discoveryManager, settingsService);
} 