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

/**
 * Create a minimal QUIC transport implementation
 * This is used when the native implementation is not available
 */
export function createBasicTransport(): QuicTransport {
  // Create a basic event emitter
  const emitter = new EventEmitter();
  const dummyConnId = 9999;
  
  // Create basic stats object
  const stats = {
    bytesSent: 0,
    bytesReceived: 0,
    requests: 0,
    requestsInProgress: 0,
    requestsSentTotal: 0,
    requestsReceivedTotal: 0,
    requestsReceivedInvalid: 0
  };
  
  console.log('[QUIC Setup] Creating fallback transport implementation');
  
  // Create minimal transport implementation
  const transport: QuicTransport = {
    type: 'quic-transport',
    promise: Promise.resolve(stats),
    connId: dummyConnId,
    
    // Basic no-op methods
    addService: () => {},
    removeService: () => {},
    clearServices: () => {},
    
    // Simple promise-based methods
    send: () => Promise.resolve(undefined),
    close: () => {
      emitter.emit('close', { code: 1000, reason: 'Fallback transport closed' });
      return Promise.resolve();
    },
    
    get stats() { return stats; },
    
    // QUIC-specific methods
    listen: () => Promise.resolve(),
    connect: (config: QuicConfig) => {
      return Promise.resolve({
        id: `fallback-connection`,
        remoteAddress: config.host || '127.0.0.1',
        remotePort: config.port || 0
      });
    },
    
    createStream: (connection: QuicConnection) => {
      return Promise.resolve({
        id: 0,
        connection,
        write: () => Promise.resolve(),
        read: () => Promise.resolve(new Uint8Array(0)),
        close: () => Promise.resolve()
      });
    },
    
    // EventEmitter methods
    on: (event, listener) => { emitter.on(event, listener); return transport; },
    once: (event, listener) => { emitter.once(event, listener); return transport; },
    off: (event, listener) => { emitter.off(event, listener); return transport; },
    emit: (event, ...args) => emitter.emit(event, ...args),
    listenerCount: (event) => emitter.listenerCount(event),
    listeners: (event) => emitter.listeners(event),
    removeAllListeners: (event) => { emitter.removeAllListeners(event); return transport; },
    setMaxListeners: (n) => { emitter.setMaxListeners(n); return transport; },
    getMaxListeners: () => emitter.getMaxListeners(),
    eventNames: () => emitter.eventNames(),
    prependListener: (event, listener) => { emitter.prependListener(event, listener); return transport; },
    prependOnceListener: (event, listener) => { emitter.prependOnceListener(event, listener); return transport; },
    rawListeners: (event) => emitter.rawListeners(event)
  };
  
  return transport;
}

/**
 * Initialize QUIC transport
 * Provides a fallback implementation if native initialization fails
 */
export function initializeQuicTransport(): boolean {
  try {
    console.log('[QUIC Setup] Initializing QUIC transport on platform:', Platform.OS);
    
    // Check if already initialized
    if (isQuicTransportInitialized()) {
      console.log('[QUIC Setup] Transport already initialized');
      return true;
    }
    
    try {
      // Try to use the actual implementation
      setPlatformForQt(quicTransportImplementation);
      
      // Verify the transport is available
      if (!getQuicTransport()) {
        throw new Error('QUIC transport not available after initialization');
      }
      
      console.log('[QUIC Setup] Transport successfully initialized');
      return true;
    } catch (error) {
      // Use fallback implementation
      console.warn('[QUIC Setup] Using fallback transport:', error);
      setPlatformForQt(createBasicTransport());
      return true;
    }
  } catch (error) {
    console.error('[QUIC Setup] Failed to initialize transport:', error);
    return false;
  }
}

export default { initializeQuicTransport }; 