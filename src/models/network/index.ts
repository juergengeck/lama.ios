/**
 * Network Models Index
 * 
 * This file exports the network models following the one.models pattern.
 * It provides a consistent entry point for importing network functionality.
 */

import { UdpModel, UdpSocket, UdpSocketOptions, UdpRemoteInfo } from './UdpModel';
import { QuicModel, QuicTransportOptions } from './QuicModel';
import { DeviceDiscoveryModel, DeviceDiscoveryConfig, Device, DeviceCapabilities } from './DeviceDiscoveryModel';
import { 
  getUDPManager, 
  resetUDPManager, 
  testUDPConnectivity, 
  testUDPLoopback,
  testUDPModule
} from './UDPSingleton';
import { initializeQuicTransport } from './setup';

// Export UdpModel and its types
export { UdpModel, UdpSocket, UdpSocketOptions, UdpRemoteInfo };

// Export QuicModel and its types
export { QuicModel, QuicTransportOptions };

// Export DeviceDiscoveryModel and its types
export { DeviceDiscoveryModel, DeviceDiscoveryConfig, Device, DeviceCapabilities };

// Export UDPSingleton helpers for backward compatibility
export { 
  getUDPManager, 
  resetUDPManager, 
  testUDPConnectivity, 
  testUDPLoopback,
  testUDPModule
};

// Export QUIC setup function
export { initializeQuicTransport };

// Singleton getters
export const getUdpModel = (): UdpModel => {
  return UdpModel.getInstance();
};

export const getQuicModel = (): QuicModel => {
  return QuicModel.getInstance();
};

export const getDeviceDiscoveryModel = (config?: Partial<DeviceDiscoveryConfig>): DeviceDiscoveryModel => {
  return DeviceDiscoveryModel.getInstance(config);
};

// Initialization helpers
export const ensureUdpInitialized = async (): Promise<UdpModel> => {
  return await UdpModel.ensureInitialized();
};

export const ensureQuicInitialized = async (options?: QuicTransportOptions): Promise<QuicModel> => {
  return await QuicModel.ensureInitialized(options);
};

export const ensureDeviceDiscoveryInitialized = async (config?: Partial<DeviceDiscoveryConfig>): Promise<DeviceDiscoveryModel> => {
  return await DeviceDiscoveryModel.ensureInitialized(config);
};

// Export a function to initialize QUIC on demand (rather than at import time)
let quicInitialized = false;
export function ensureQuicTransportInitialized(): boolean {
  if (quicInitialized) {
    return true;
  }
  
  try {
    const result = initializeQuicTransport();
    quicInitialized = result;
    return result;
  } catch (error) {
    console.error('[QUIC] Failed to initialize transport:', error);
    return false;
  }
} 