/**
 * QuicModel - Manages QUIC transport and UDP functionality
 * 
 * Follows the one.models pattern for consistency with other models
 * Provides a single point of initialization and management for QUIC and UDP
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { setPlatformForQt, getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import { UDPManager } from './UDPManager';
import type { UDPSocket, UDPSocketOptions } from './types';

/**
 * QuicModel - Manages QUIC transport and UDP functionality
 * 
 * This model centralizes the initialization and management of QUIC transport
 * and UDP functionality, following the one.models pattern for consistency.
 */
export class QuicModel extends Model {
  private _quicTransport: QuicTransport | null = null;
  private _udpManager: UDPManager | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  
  // Events
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onUdpReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  
  constructor() {
    super();
    console.debug('[QuicModel] Created');
  }
  
  /**
   * Initialize the QUIC model
   * 
   * This method initializes both QUIC transport and UDP manager.
   * It ensures that initialization happens only once.
   */
  async init(): Promise<void> {
    if (this._initialized) {
      console.debug('[QuicModel] Already initialized');
      return;
    }
    
    if (this._initializing) {
      console.debug('[QuicModel] Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    console.debug('[QuicModel] Initializing');
    
    try {
      // Initialize QUIC transport
      await this.initQuicTransport();
      
      // Initialize UDP manager
      await this.initUdpManager();
      
      this._initialized = true;
      this._initializing = false;
      console.debug('[QuicModel] Initialization complete');
    } catch (error) {
      this._initializing = false;
      console.error('[QuicModel] Initialization failed:', error);
      this.onQuicError.emit(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
  
  /**
   * Initialize QUIC transport
   * 
   * This method initializes the QUIC transport or retrieves the already
   * initialized instance if available.
   */
  private async initQuicTransport(): Promise<void> {
    console.debug('[QuicModel] Initializing QUIC transport');
    
    try {
      // First try to get the existing QUIC transport
      try {
        this._quicTransport = getQuicTransport();
        console.debug('[QuicModel] Using existing QUIC transport');
      } catch (error) {
        // If not initialized, create and initialize it here
        console.debug('[QuicModel] QUIC transport not initialized, creating new instance');
        
        // Use the implementation export from quic-transport.js
        // This is already an instance of ExpoQuicTransport
        
        // Set the platform implementation
        // Use type assertion since we know the implementation is compatible
        setPlatformForQt(quicTransportImplementation as unknown as QuicTransport);
        
        // Store the reference
        this._quicTransport = quicTransportImplementation as unknown as QuicTransport;
        
        console.debug('[QuicModel] QUIC transport initialized');
      }
      
      console.debug('[QuicModel] QUIC transport initialized');
      this.onQuicReady.emit();
    } catch (error) {
      console.error('[QuicModel] Failed to initialize QUIC transport:', error);
      throw error;
    }
  }
  
  /**
   * Initialize UDP manager
   * 
   * This method initializes the UDP manager for socket management.
   */
  private async initUdpManager(): Promise<void> {
    console.debug('[QuicModel] Initializing UDP manager');
    
    try {
      this._udpManager = new UDPManager();
      await this._udpManager.init();
      console.debug('[QuicModel] UDP manager initialized');
      this.onUdpReady.emit();
    } catch (error) {
      console.error('[QuicModel] Failed to initialize UDP manager:', error);
      throw error;
    }
  }
  
  /**
   * Get QUIC transport instance
   * 
   * This getter provides access to the initialized QUIC transport.
   * It throws an error if the transport is not initialized.
   */
  get quicTransport(): QuicTransport {
    if (!this._quicTransport) {
      throw new Error('QUIC transport not initialized');
    }
    return this._quicTransport;
  }
  
  /**
   * Get UDP manager instance
   * 
   * This getter provides access to the initialized UDP manager.
   * It throws an error if the manager is not initialized.
   */
  get udpManager(): UDPManager {
    if (!this._udpManager) {
      throw new Error('UDP manager not initialized');
    }
    return this._udpManager;
  }
  
  /**
   * Create a UDP socket
   * 
   * This convenience method creates a UDP socket through the UDP manager.
   */
  createUdpSocket(options: UDPSocketOptions = {}): UDPSocket {
    return this.udpManager.createSocket(options);
  }
  
  /**
   * Check if the model is initialized
   */
  isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Shutdown QUIC components
   * 
   * This method properly shuts down all QUIC and UDP components,
   * ensuring resources are released.
   */
  async shutdown(): Promise<void> {
    console.debug('[QuicModel] Shutting down');
    
    // Shutdown UDP manager
    if (this._udpManager) {
      await this._udpManager.shutdown();
      this._udpManager = null;
    }
    
    // Reset QUIC transport reference
    this._quicTransport = null;
    this._initialized = false;
    
    console.debug('[QuicModel] Shutdown complete');
  }
} 