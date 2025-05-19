/**
 * Network transport initialization
 *
 * This module handles the initialization of the network transport systems
 * including QUIC and UDP for post-login communication.
 */

import { setPlatformForQt, getQuicTransport, isQuicTransportInitialized } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport, QuicConfig, QuicConnection, QuicStream } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import Debug from 'debug';
import { Platform, NativeModules } from 'react-native';
import { EventEmitter } from 'events';
import { UdpModel } from './UdpModel';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:network:setup');

// Discovery service type
export const DISCOVERY_SERVICE_TYPE = 1;

// Track initialization state
let networkInitialized = false;
let initializationPromise: Promise<boolean> | null = null;

/**
 * Initialize network transports
 * This should be called in the post-login flow
 */
export async function initializeQuicTransport(): Promise<boolean> {
  // Prevent multiple simultaneous initialization attempts
  if (initializationPromise) {
    console.log('[Network Setup] Initialization already in progress, returning existing promise');
    return initializationPromise;
  }
  
  // If already initialized, return immediately
  if (networkInitialized) {
    console.log('[Network Setup] Network already initialized, skipping');
    return true;
  }
  
  initializationPromise = (async () => {
    console.log('[Network Setup] Initializing network components on platform:', Platform.OS);
    
    try {
      // 1. Initialize UDP model first
      console.log('[Network Setup] Initializing UdpModel...');
      const udpModel = UdpModel.getInstance();
      const udpResult = await udpModel.init();
      if (!udpResult) {
        console.warn('[Network Setup] UdpModel initialization failed, continuing with QUIC setup');
      } else {
        console.log('[Network Setup] UdpModel initialized successfully');
      }
      
      // 2. Initialize QUIC transport
      console.log('[Network Setup] Setting Expo QUIC transport implementation');
      
      // Always set the Expo implementation
      setPlatformForQt(quicTransportImplementation);
      
      // Verify the transport is available
      const transport = getQuicTransport();
      if (!transport) {
        console.error('[Network Setup] Failed to get QUIC transport after initialization');
        return false;
      }
      
      // Verify the transport has the expected methods
      if (typeof (transport as any).start === 'function') {
        console.log('[Network Setup] QUIC transport has start() method');
      } else {
        console.warn('[Network Setup] QUIC transport does not have start() method');
      }
      
      console.log('[Network Setup] Network initialization completed successfully');
      networkInitialized = true;
      return true;
    } catch (error) {
      console.error('[Network Setup] Critical error during network initialization:', error);
      return false;
    }
  })();
  
  try {
    const result = await initializationPromise;
    initializationPromise = null;
    return result;
  } catch (error) {
    console.error('[Network Setup] Error during initialization promise handling:', error);
    initializationPromise = null;
    return false;
  }
}

/**
 * Check if network is initialized
 */
export function isNetworkInitialized(): boolean {
  return networkInitialized;
}

/**
 * Force re-initialization of network components
 * Useful for recovery after network changes or errors
 */
export async function reinitializeNetwork(): Promise<boolean> {
  // Reset initialization state
  networkInitialized = false;
  initializationPromise = null;
  
  // Reinitialize
  return initializeQuicTransport();
}

export default { 
  initializeQuicTransport, 
  isNetworkInitialized,
  reinitializeNetwork,
  DISCOVERY_SERVICE_TYPE
}; 