import type { AppModel } from '@src/models/AppModel';
import type { DeviceSettingsService } from './DeviceSettingsService';

/**
 * Register services with the AppModel
 * @param appModel AppModel instance
 * @param deviceSettingsService DeviceSettingsService instance
 */
export function registerServices(
  appModel: AppModel,
  deviceSettingsService: DeviceSettingsService
): void {
  // Register device settings service
  appModel.registerService('deviceSettings', deviceSettingsService);
  
  console.debug('[Services] Services registered with AppModel');
} 