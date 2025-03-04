import { DeviceDiscoveryModel } from '@src/models/network';
import { DeviceSettingsService } from './DeviceSettingsService';
import { DeviceDiscoveryService } from './DeviceDiscoveryService';

/**
 * Create a device discovery service
 * @param discoveryModel Device discovery model
 * @param settingsService Device settings service
 * @returns Device discovery service
 */
export function createDeviceDiscoveryService(
  discoveryModel: DeviceDiscoveryModel,
  settingsService: DeviceSettingsService
): DeviceDiscoveryService {
  return new DeviceDiscoveryService(discoveryModel, settingsService);
} 