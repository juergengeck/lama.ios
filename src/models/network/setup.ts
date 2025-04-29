/**
 * QUIC transport initialization
 *
 * This module handles the initialization of the QUIC transport system
 * using the one.core implementation.
 */

import { setPlatformForQt, getQuicTransport, isQuicTransportInitialized } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import Debug from 'debug';
import { Platform } from 'react-native';
import { EventEmitter } from 'events';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:quic:transport');

/**
 * Create a minimal QUIC transport implementation
 * This is a temporary solution until the native implementation is available
 */
function createBasicTransport(): any {
  // Create a basic transport implementation that satisfies the interface
  const emitter = new EventEmitter();
  
  // This is a minimal implementation to avoid null reference errors
  // It doesn't actually implement QUIC functionality
  return {
    // Basic event methods
    on: (event: string, listener: (...args: any[]) => void) => emitter.on(event, listener),
    once: (event: string, listener: (...args: any[]) => void) => emitter.once(event, listener),
    off: (event: string, listener: (...args: any[]) => void) => emitter.off(event, listener),
    emit: (event: string, ...args: any[]) => emitter.emit(event, ...args),
    
    // Required QuicTransport properties
    type: 'fallback',
    listen: () => Promise.resolve(true),
    createStream: () => ({}),
    close: () => Promise.resolve(),
    isConnected: () => false,
    connect: () => Promise.resolve(true),
    disconnect: () => Promise.resolve(true),
    
    // Mark as a fallback implementation
    _isFallbackImplementation: true
  };
}

/**
 * Initialize the QUIC transport by configuring one.core
 * 
 * @returns true if initialization was successful, false otherwise
 */
export function initializeQuicTransport(): boolean {
  try {
    debug('Initializing QUIC transport');
    console.log('[QUIC Setup] Initializing QUIC transport on platform:', Platform.OS);
    
    // Check if already initialized
    if (isQuicTransportInitialized()) {
      debug('QUIC transport already initialized');
      return true;
    }
    
    // Use the actual implementation from one.core
    setPlatformForQt(quicTransportImplementation);
    
    // Verify the transport is available
    const registeredTransport = getQuicTransport();
    if (!registeredTransport) {
      debug('QUIC transport not available after initialization');
      return false;
    }
    
    // Verify it's an EventEmitter instance
    const isEventEmitter = registeredTransport instanceof EventEmitter;
    console.log('[QUIC Setup] Transport is an EventEmitter instance:', isEventEmitter);

    // Verify event emitter methods are accessible
    const hasOn = typeof registeredTransport.on === 'function';
    const hasEmit = typeof registeredTransport.emit === 'function';
    console.log('[QUIC Setup] Transport has required methods:', { on: hasOn, emit: hasEmit });
    
    debug('QUIC transport initialized successfully');
    return true;
  } catch (error) {
    debug('Failed to initialize QUIC transport:', error);
    console.error('[QUIC] Failed to initialize transport:', error);
    return false;
  }
}

export default {
  initializeQuicTransport
}; 