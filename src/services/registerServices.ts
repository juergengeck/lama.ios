/**
 * Register Services
 * 
 * This function registers all services with the application model.
 */

import { NetworkConnectivityService } from './NetworkConnectivityService';
import { getUDPManager } from '../models/network/UDPSingleton';
import Debug from 'debug';

// Enable debug logging
const debug = Debug('one:services:register');

// Service instances
let networkConnectivityService: NetworkConnectivityService | null = null;

/**
 * Register all services with the application model
 * 
 * @param appModel The application model
 * @param deviceSettingsService The device settings service
 */
export function registerServices(appModel: any, deviceSettingsService: any): void {
  debug('Registering services with app model');
  
  try {
    // Initialize and register network connectivity service
    if (!networkConnectivityService) {
      debug('Creating NetworkConnectivityService');
      networkConnectivityService = new NetworkConnectivityService();
      
      // Initialize in the background - don't await
      networkConnectivityService.init().catch(error => {
        console.error('[Services] Failed to initialize NetworkConnectivityService:', error);
      });
      
      debug('NetworkConnectivityService created');
    }
    
    // Initialize UDP manager in the background
    getUDPManager().catch(error => {
      console.error('[Services] Failed to initialize UDPManager:', error);
    });
    
    // Register services with app model (if needed)
    if (appModel && typeof appModel.registerService === 'function') {
      debug('Registering services with app model');
      
      // Register device settings service
      if (deviceSettingsService) {
        appModel.registerService('deviceSettings', deviceSettingsService);
        debug('DeviceSettingsService registered');
      }
      
      // Register network connectivity service
      if (networkConnectivityService) {
        appModel.registerService('networkConnectivity', networkConnectivityService);
        debug('NetworkConnectivityService registered');
      }
    }
    
    debug('Services registered successfully');
  } catch (error) {
    debug('Error registering services: %o', error);
    console.error('[Services] Failed to register services:', error);
  }
}

/**
 * Get the network connectivity service instance
 */
export function getNetworkConnectivityService(): NetworkConnectivityService | null {
  return networkConnectivityService;
}

/**
 * Clean up all services
 */
export function cleanupServices(): void {
  debug('Cleaning up services');
  
  try {
    // Clean up network connectivity service
    if (networkConnectivityService) {
      networkConnectivityService.cleanup();
      networkConnectivityService = null;
      debug('NetworkConnectivityService cleaned up');
    }
  } catch (error) {
    debug('Error cleaning up services: %o', error);
    console.error('[Services] Failed to clean up services:', error);
  }
}

export default {
  registerServices,
  getNetworkConnectivityService,
  cleanupServices
}; 