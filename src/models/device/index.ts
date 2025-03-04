/**
 * Device Models
 * 
 * This file re-exports models from the network directory.
 * All code should now import from here or directly from the network directory.
 */

// Re-export all device-related models and types from the network directory
export {
  DeviceDiscoveryModel,
  DeviceDiscoveryConfig,
  Device,
  DeviceCapabilities,
  getDeviceDiscoveryModel,
  ensureDeviceDiscoveryInitialized
} from '../network'; 