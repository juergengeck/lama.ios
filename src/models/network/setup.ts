/**
 * QUIC transport initialization
 *
 * This module handles the initialization of the QUIC transport system
 * using the one.core implementation.
 */

import { setPlatformForQt, getQuicTransport, isQuicTransportInitialized } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport, QuicConfig, QuicConnection, QuicStream } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import Debug from 'debug';
import { Platform } from 'react-native';
import { EventEmitter } from 'events';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:quic:transport');

// Discovery service type
export const DISCOVERY_SERVICE_TYPE = 1;

/**
 * Initialize QUIC transport
 * Always sets the Expo implementation
 */
export function initializeQuicTransport(): boolean {
  try {
    console.log('[QUIC Setup] Setting Expo QUIC transport on platform:', Platform.OS);
    
    // Always set the Expo implementation
    setPlatformForQt(quicTransportImplementation);
    
    // Verify the transport is available
    const transport = getQuicTransport();
    if (!transport) {
      console.error('[QUIC Setup] Failed to get QUIC transport after initialization');
      return false;
    }
    
    // Verify the transport has the expected methods
    if (typeof (transport as any).start === 'function') {
      console.log('[QUIC Setup] QUIC transport has start() method');
    } else {
      console.warn('[QUIC Setup] QUIC transport does not have start() method');
    }
    
    console.log('[QUIC Setup] QUIC transport successfully initialized');
    return true;
  } catch (error) {
    console.error('[QUIC Setup] Critical error during QUIC transport initialization:', error);
    return false;
  }
}

export default { initializeQuicTransport, DISCOVERY_SERVICE_TYPE }; 