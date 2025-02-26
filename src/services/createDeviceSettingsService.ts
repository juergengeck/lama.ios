import { DeviceSettingsService } from './DeviceSettingsService';
import type { DeviceSettingsGroup } from '@src/types/device';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';

interface Model extends BaseModel {
  propertyTree: {
    getValue: (key: string) => Promise<string | null>;
    setValue: (key: string, value: string) => Promise<void>;
  };
}

/**
 * Create a DeviceSettingsService instance in a non-React context
 * @param instance The model instance with propertyTree
 * @returns DeviceSettingsService instance
 */
export async function createDeviceSettingsService(instance: Model): Promise<DeviceSettingsService> {
  // Load device settings from propertyTree
  const savedDeviceSettings = await instance.propertyTree.getValue('deviceSettings');
  
  // Default device settings
  const defaultDeviceSettings: DeviceSettingsGroup = {
    $type$: 'Settings.device',
    devices: {},
    discoveryEnabled: true,
    discoveryPort: 49497,
    autoConnect: false,
    addOnlyConnectedDevices: false, // Default to adding all discovered devices
    defaultDataPresentation: {
      $type$: 'ESP32DataPresentation',
      format: 'json'
    }
  };
  
  // Parse saved settings or use defaults
  const deviceSettings = savedDeviceSettings 
    ? JSON.parse(savedDeviceSettings) as DeviceSettingsGroup
    : defaultDeviceSettings;
  
  // Create save callback
  const saveCallback = async (settings: DeviceSettingsGroup): Promise<void> => {
    await instance.propertyTree.setValue('deviceSettings', JSON.stringify(settings));
  };
  
  // Create and return service
  return new DeviceSettingsService(deviceSettings, saveCallback);
} 