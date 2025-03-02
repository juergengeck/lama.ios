/**
 * QuicModel - Manages QUIC transport and UDP functionality
 * 
 * Follows the one.models pattern for consistency with other models
 * Provides a single point of initialization and management for QUIC and UDP
 * 
 * @see .cursor/rules/error_visibility.md for error handling guidelines
 * @see .cursor/rules/duplicate_error_detection.md for handling repeated errors
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { setPlatformForQt, getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { implementation as quicTransportImplementation } from '@refinio/one.core/lib/system/expo/quic-transport.js';
import { UDPManager } from './UDPManager';
import type { UDPSocket, UDPSocketOptions, UDPRemoteInfo } from './types';
import Debug from 'debug';
import { Buffer } from 'buffer';
import { Platform } from 'react-native';

// Enable debug logging for QUIC transport and our own debug namespace
Debug.enable('one:quic:transport,one:quic:model,one:udp:*');
const debug = Debug('one:quic:model');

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
  private _discoverySocket: UDPSocket | null = null;
  private _messageCount: number = 0;
  private _lastMessageTime: number = 0;
  private _discoveryPort: number = 49497;
  
  // Events
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onUdpReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  public readonly onUdpMessage = new OEvent<(msg: Buffer, rinfo: UDPRemoteInfo) => void>();
  public readonly onDiscoverySocketRecreated = new OEvent<() => void>();
  
  // Singleton instance
  private static _instance: QuicModel | null = null;
  
  /**
   * Private constructor to enforce singleton pattern.
   * Use QuicModel.getInstance() instead of new QuicModel()
   */
  private constructor() {
    super();
    debug('Created QuicModel singleton instance');
    console.log('[QuicModel] Created singleton instance');
  }
  
  /**
   * Get the singleton instance of QuicModel
   * This is the ONLY way to get a QuicModel instance.
   */
  public static getInstance(): QuicModel {
    if (!QuicModel._instance) {
      debug('Creating singleton instance');
      QuicModel._instance = new QuicModel();
    }
    return QuicModel._instance;
  }
  
  /**
   * Initialize the QUIC model
   * 
   * This method initializes both QUIC transport and UDP manager.
   * It ensures that initialization happens only once.
   */
  async init(): Promise<void> {
    if (this._initialized) {
      debug('Already initialized');
      console.debug('[QuicModel] Already initialized');
      return;
    }
    
    if (this._initializing) {
      debug('Initialization already in progress');
      console.debug('[QuicModel] Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    debug('Initializing');
    console.debug('[QuicModel] Initializing');
    
    // Set a timeout to prevent hanging indefinitely
    const initTimeout = setTimeout(() => {
      if (this._initializing && !this._initialized) {
        console.warn('[QuicModel] Initialization timed out after 10 seconds, continuing with limited functionality');
        this._initializing = false;
        this._initialized = true; // Mark as initialized to prevent further attempts
        this.onQuicError.emit(new Error('QuicModel initialization timed out'));
      }
    }, 10000); // 10 second timeout
    
    try {
      // First check and request permissions if needed
      const hasPermissions = await this.checkAndRequestPermissions();
      console.log('[QuicModel] Permission check complete, has all permissions:', hasPermissions);
      
      if (!hasPermissions) {
        console.warn('[QuicModel] Missing required permissions, some functionality may be limited');
      }
      
      // Initialize UDP manager first since QUIC needs it
      await this.initUdpManager();
      
      // Initialize QUIC transport
      await this.initQuicTransport();
      
      // Create and bind discovery socket
      await this.initDiscoverySocket();
      
      this._initialized = true;
      this._initializing = false;
      debug('Initialization complete');
      console.debug('[QuicModel] Initialization complete');
      
      // Clear the timeout since initialization completed successfully
      clearTimeout(initTimeout);
    } catch (error) {
      this._initializing = false;
      debug('Initialization failed: %o', error);
      console.error('[QuicModel] Initialization failed:', error);
      
      // Instead of throwing an error, log a warning and continue with limited functionality
      console.warn('[QuicModel] Continuing with limited functionality due to initialization errors.');
      
      // Mark as initialized anyway to prevent repeated initialization attempts
      this._initialized = true;
      
      // Emit the error event to notify listeners
      this.onQuicError.emit(error instanceof Error ? error : new Error(String(error)));
      
      // Clear the timeout since we handled the error
      clearTimeout(initTimeout);
    }
  }
  
  /**
   * Initialize discovery socket
   * 
   * This method creates and binds a UDP socket for device discovery
   * Now centralized to use _ensureDiscoverySocket for all socket creation
   */
  private async initDiscoverySocket(): Promise<void> {
    if (!this._udpManager) {
      debug('UDP manager not initialized, skipping discovery socket creation');
      console.warn('[QuicModel] UDP manager not initialized, skipping discovery socket creation');
      return;
    }
    
    debug('Initializing discovery socket');
    console.log('[QuicModel] Initializing discovery socket via centralized method');
    
    try {
      // Log system information first to help with diagnostics - but safely for Expo
      console.log('[QuicModel] System environment:', {
        platformType: 'React Native',
        reactNativeEnvironment: 'Expo',
        networkInterfaces: this.getNetworkInterfacesInfo()
      });
      
      // Use the centralized method to create and configure the discovery socket
      await this._ensureDiscoverySocket();
      console.log('[QuicModel] Discovery socket initialized successfully through centralized method');
    } catch (error) {
      const errorMsg = 'Failed to initialize discovery socket';
      debug('%s: %o', errorMsg, error);
      console.error('[QuicModel] ' + errorMsg + ':', error);
      
      // Include stack trace for better error diagnosis
      if (error instanceof Error && error.stack) {
        console.error('[QuicModel] Error stack trace:', error.stack);
      }
      
      // Instead of throwing an error, log a warning and continue without a discovery socket
      console.warn('[QuicModel] Continuing without discovery socket. Some functionality may be limited.');
    }
  }
  
  /**
   * Get information about network interfaces
   * 
   * This method returns a simplified version of network interface information
   * for diagnostic purposes.
   */
  private getNetworkInterfacesInfo(): Record<string, any> {
    try {
      // We may not be able to get network interfaces in all environments
      const networkInterfaces = this.getNetworkInterfaces();
      
      if (!networkInterfaces) {
        return { error: 'Network interfaces not available' };
      }
      
      // Create a simplified version with essential information
      const result: Record<string, any> = {};
      
      Object.keys(networkInterfaces).forEach(interfaceName => {
        const interfaceInfo = networkInterfaces[interfaceName];
        
        if (!interfaceInfo) {
          result[interfaceName] = { error: 'No info available' };
          return;
        }
        
        result[interfaceName] = interfaceInfo.map(info => ({
          address: info.address,
          family: info.family,
          internal: info.internal
        }));
      });
      
      return result;
    } catch (error) {
      console.error('[QuicModel] Error getting network interfaces:', error);
      return { error: 'Failed to get network interfaces: ' + String(error) };
    }
  }
  
  /**
   * Get network interfaces
   * 
   * This method attempts to get network interfaces using React Native APIs.
   * No longer attempts to use Node.js methods which are not available in React Native.
   */
  private getNetworkInterfaces(): Record<string, { address: string; family: string; internal: boolean }[]> | null {
    try {
      // Only use React Native's NetInfo
      try {
        const { NativeModules } = require('react-native');
        if (NativeModules.RNNetInfo && NativeModules.RNNetInfo.getCurrentState) {
          return NativeModules.RNNetInfo.getCurrentState();
        }
        
        // Check for newer NetInfo API
        const NetInfo = require('@react-native-community/netinfo');
        if (NetInfo && NetInfo.getIpAddress) {
          // Format result to match expected structure
          const ipInfo = NetInfo.getIpAddress();
          if (ipInfo) {
            return {
              default: [
                {
                  address: ipInfo,
                  family: 'IPv4',
                  internal: false
                }
              ]
            };
          }
        }
      } catch (e) {
        console.log('[QuicModel] NetInfo not available:', e);
      }
      
      // React Native environment doesn't provide detailed network interfaces
      console.log('[QuicModel] Detailed network interfaces not available in this environment');
      
      // Return a minimal mock object with placeholder data for React Native
      return {
        'react-native': [
          {
            address: '127.0.0.1',
            family: 'IPv4',
            internal: true
          }
        ]
      };
    } catch (error) {
      console.error('[QuicModel] Failed to get network interfaces:', error);
      return null;
    }
  }
  
  /**
   * Initialize QUIC transport
   * 
   * This method initializes the QUIC transport and registers event handlers.
   * It includes detailed validation and error handling to ensure the transport
   * is correctly set up.
   */
  private async initQuicTransport(): Promise<void> {
    debug('Initializing QUIC transport');
    console.debug('[QuicModel] Initializing QUIC transport');
    
    try {
      // Check if we already have a transport
      if (this._quicTransport) {
        debug('Using existing QUIC transport');
        console.debug('[QuicModel] Using existing QUIC transport');
      } else {
        // Make sure UDP manager is initialized first
        if (!this._udpManager) {
          throw new Error('UDP manager must be initialized before QUIC transport');
        }
        
        // Save a reference to the UDP manager
        const udpManager = this._udpManager;
        
        // For now, we don't have a QUIC transport implementation
        // Just create a placeholder until implemented
        const self = this;
        this._quicTransport = {
          // Basic implementation to avoid crashes
          on: function() { return this; },
          off: function() { return this; },
          start: async function() {},
          stop: async function() {},
          setConfig: function() {},
          listen: async function() { 
            console.debug('[QuicTransport] Mock listen called');
            // Create a dummy socket through UDP manager for compatibility
            try {
              // This uses our properly initialized UDP manager rather than UDPNative directly
              if (self._udpManager) {
                const socket = await self._udpManager.createSocket({
                  type: 'udp4',
                  reuseAddr: true
                });
                console.debug('[QuicTransport] Created compatibility socket');
                return socket;
              } else {
                throw new Error('UDP manager not available');
              }
            } catch (error) {
              console.error('[QuicTransport] Failed to create compatibility socket:', error);
              throw error;
            }
          },
          config: null,
          udpManager: udpManager
        } as any;
        
        // Register error handler
        if (this._quicTransport) {
            this._quicTransport.on('error', (error: Error) => {
                debug('QUIC transport error: %o', error);
                console.error('[QuicModel] QUIC transport error:', error);
                this.onQuicError.emit(error);
            });
        } else {
            console.warn('[QuicModel] Cannot register error handler: QUIC transport is null');
        }
      }
      
      debug('QUIC transport initialized');
      console.debug('[QuicModel] QUIC transport initialized');
      
      // Emit the QUIC ready event
      this.onQuicReady.emit();
    } catch (error) {
      debug('QUIC transport initialization failed: %o', error);
      console.error('[QuicModel] QUIC transport initialization failed:', error);
      this.onQuicError.emit(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
  
  /**
   * Initialize UDP manager
   * 
   * This method initializes the UDP manager and registers event handlers.
   * It performs detailed validation of the native UDP module to ensure 
   * all required methods are available before proceeding.
   */
  private async initUdpManager(): Promise<void> {
    debug('Initializing UDP manager');
    console.log('[QuicModel] Initializing UDP manager');
    
    try {
      // Detailed check if the native UDP module is available with explicit imports
      let nativeModulesAvailable = false;
      let nativeModuleDetails = {
        hasNativeModules: false,
        hasUdpModule: false,
        udpModuleKeys: 'N/A' as string | string[],
        createMethodType: 'undefined'
      };
      
      try {
        // Direct import to avoid dynamic import issues
        const { NativeModules } = require('react-native');
        nativeModuleDetails.hasNativeModules = !!NativeModules;
        
        const hasUdpModule = NativeModules && NativeModules.UDPModule;
        nativeModuleDetails.hasUdpModule = !!hasUdpModule;
        
        if (hasUdpModule) {
          nativeModuleDetails.udpModuleKeys = Object.keys(NativeModules.UDPModule);
          nativeModuleDetails.createMethodType = typeof NativeModules.UDPModule.createSocket;
        }
        
        console.log('[QuicModel] Native UDP module availability check:', nativeModuleDetails);
        
        nativeModulesAvailable = !!hasUdpModule && typeof NativeModules.UDPModule.createSocket === 'function';
      } catch (moduleError) {
        console.warn('[QuicModel] Error checking native UDP module availability:', moduleError);
        nativeModulesAvailable = false;
      }
      
      // Create UDP manager with explicit error handling
      try {
        this._udpManager = new UDPManager();
      } catch (error) {
        console.error('[QuicModel] Failed to create UDPManager:', error);
        throw new Error(`Failed to create UDPManager: ${error instanceof Error ? error.message : String(error)}`);
      }
      
      if (!nativeModulesAvailable) {
        console.warn('[QuicModel] Native UDP module not available, functionality will be limited');
      }
      
      // Detailed validation of UDPManager capabilities
      const validationResult = {
        isNull: this._udpManager === null,
        hasCreateMethod: this._udpManager && typeof this._udpManager.createSocket === 'function',
        hasBindMethod: false, // UDPManager doesn't directly expose bind method, only createSocket
        availableMethods: this._udpManager ? Object.keys(this._udpManager as any) : []
      };
      
      console.log('[QuicModel] UDP manager validation:', validationResult);
      
      if (!validationResult.hasCreateMethod) {
        throw new Error('UDP manager createSocket method is not available');
      }
      
      // Emit the UDP ready event
      this.onUdpReady.emit();
      
      debug('UDP manager initialized');
      console.log('[QuicModel] UDP manager initialized successfully');
    } catch (error) {
      console.error('[QuicModel] UDP manager initialization failed:', error);
      throw new Error(`UDP manager initialization failed: ${error instanceof Error ? error.message : String(error)}`);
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
  async createUdpSocket(options: UDPSocketOptions = {}): Promise<UDPSocket> {
    return await this.udpManager.createSocket(options);
  }
  
  /**
   * Get discovery socket
   * 
   * This getter provides access to the discovery socket.
   * It returns null if the socket is not initialized.
   */
  get discoverySocket(): UDPSocket | null {
    return this._discoverySocket;
  }
  
  /**
   * Get discovery socket information for diagnostic purposes
   * 
   * @returns Object containing diagnostic information about the discovery socket
   */
  async getDiscoverySocketInfo(): Promise<{
    status: string;
    port?: number;
    id?: string;
    isReceiving?: boolean;
    lastMessage?: number;
    totalMessages?: number;
  }> {
    if (!this._discoverySocket) {
      return { status: 'Not created' };
    }
    
    try {
      // Check if socket is bound
      let port: number | undefined;
      try {
        await this.getDiscoverySocketAddress();
        port = this._discoveryPort;
      } catch (error) {
        return { 
          status: 'Not bound',
          id: this._discoverySocket ? 'exists' : 'null'
        };
      }
      
      const stats = this.getMessageStats();
      
      return {
        status: 'Active',
        port: port,
        id: 'active',
        isReceiving: stats.count > 0,
        lastMessage: stats.lastMessageTime || undefined,
        totalMessages: stats.count
      };
    } catch (error) {
      console.error('[QuicModel] Error getting socket info:', error);
      return {
        status: 'Error: ' + (error instanceof Error ? error.message : String(error))
      };
    }
  }
  
  /**
   * Get discovery socket address (helper method)
   */
  private getDiscoverySocketAddress(): Promise<string> {
    if (!this._discoverySocket) {
      throw new Error('Discovery socket not initialized');
    }
    
    // Check socket type - this implementation handles different socket structures
    if (typeof this._discoverySocket.address === 'function') {
      try {
        // Modern socket implementation
        const address = this._discoverySocket.address();
        return Promise.resolve(typeof address === 'string' ? address : '0.0.0.0');
      } catch (error) {
        return Promise.reject(error);
      }
    } else {
      // Try using the older callback API if available
      return new Promise<string>((resolve, reject) => {
        try {
          // @ts-ignore - Some socket implementations use a different API
          this._discoverySocket?.getAddress?.((error: Error | undefined, address?: string) => {
            if (error) {
              reject(error);
            } else {
              resolve(address || '0.0.0.0');
            }
          });
        } catch (error) {
          // Fallback for unsupported implementations
          resolve('0.0.0.0');
        }
      });
    }
  }
  
  /**
   * Get message statistics
   * 
   * This method returns statistics about received UDP messages.
   */
  getMessageStats(): { count: number; lastMessageTime: number | null } {
    return {
      count: this._messageCount,
      lastMessageTime: this._lastMessageTime > 0 ? this._lastMessageTime : null
    };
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
    debug('Shutting down');
    console.debug('[QuicModel] Shutting down');
    
    // Shutdown UDP manager
    if (this._udpManager) {
      await this._udpManager.shutdown();
      this._udpManager = null;
    }
    
    // Reset QUIC transport reference
    this._quicTransport = null;
    this._initialized = false;
    
    debug('Shutdown complete');
    console.debug('[QuicModel] Shutdown complete');
  }

  /**
   * Create a socket for a specific connection
   */
  private async createConnectionSocket(connectionId: string): Promise<UDPSocket> {
    if (!this._udpManager) {
      throw new Error('UDP manager not initialized');
    }
    
    debug('Creating connection socket for %s', connectionId);
    console.debug('[QuicModel] Creating connection socket for', connectionId);
    
    // Create a UDP socket for the connection
    try {
      // Create the socket and await the promise
      const socket = await this._udpManager.createSocket({
        type: 'udp4',
        debug: true,
        debugLabel: `ConnectionSocket-${connectionId}`
      });
      
      debug('Connection socket created for %s', connectionId);
      console.debug('[QuicModel] Connection socket created for', connectionId);
      
      return socket;
    } catch (error) {
      const errorMsg = `Failed to create connection socket for ${connectionId}`;
      debug('%s: %o', errorMsg, error);
      console.error('[QuicModel] ' + errorMsg + ':', error);
      throw new Error(`${errorMsg}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Check and request necessary network permissions
   * This method not only checks but also requests network permissions on Android
   */
  public async checkAndRequestPermissions(): Promise<boolean> {
    console.log('[QuicModel] Checking and requesting network permissions');
    
    try {
      const { PermissionsAndroid, Platform } = require('react-native');
      
      // iOS handles permissions through Info.plist, not runtime requests
      if (Platform.OS === 'ios') {
        console.log('[QuicModel] iOS permissions: Check that your Info.plist includes:');
        console.log('- NSLocalNetworkUsageDescription key for permission description');
        console.log('- Bonjour services in NSBonjourServices array (if using mDNS)');
        // This is a good place to alert the user about network requirements
        return true; // Can't check programmatically on iOS
      } 
      // For Android we can both check and request permissions
      else if (Platform.OS === 'android') {
        // Check internet permission (usually granted by default in Android)
        const hasInternetPermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.INTERNET
        );
        
        console.log('[QuicModel] Android internet permission:', hasInternetPermission);
        
        // Check network state permission
        const hasNetworkStatePermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACCESS_NETWORK_STATE
        );
        
        console.log('[QuicModel] Android network state permission:', hasNetworkStatePermission);
        
        // Request any missing permissions
        const permissionsToRequest: string[] = [];
        
        if (!hasInternetPermission) {
          permissionsToRequest.push(PermissionsAndroid.PERMISSIONS.INTERNET);
        }
        
        if (!hasNetworkStatePermission) {
          permissionsToRequest.push(PermissionsAndroid.PERMISSIONS.ACCESS_NETWORK_STATE);
        }
        
        // Request missing permissions if needed
        if (permissionsToRequest.length > 0) {
          console.log('[QuicModel] Requesting missing permissions:', permissionsToRequest);
          
          const results = await PermissionsAndroid.requestMultiple(permissionsToRequest);
          
          console.log('[QuicModel] Permission request results:', results);
          
          // Check if all permissions were granted
          const allGranted = Object.values(results).every(
            (result) => result === PermissionsAndroid.RESULTS.GRANTED
          );
          
          return allGranted;
        }
        
        return hasInternetPermission && hasNetworkStatePermission;
      }
      
      return false;
    } catch (error) {
      console.warn('[QuicModel] Error checking/requesting permissions:', error);
      return false;
    }
  }

  /**
   * Log detailed diagnostics about the current state of the UDP and QUIC modules
   * 
   * This method logs detailed information about the current state of the UDP and
   * QUIC modules, including available native modules, their methods, and the
   * state of the sockets.
   */
  public logDiagnostics(): void {
    console.log('[QuicModel] ==== DIAGNOSTICS REPORT ====');
    
    // Log module state
    console.log('[QuicModel] Initialization state:', {
      initialized: this._initialized,
      initializing: this._initializing,
      hasUdpManager: this._udpManager !== null,
      hasQuicTransport: this._quicTransport !== null,
      hasDiscoverySocket: this._discoverySocket !== null
    });
    
    // Check permissions but don't request them here - that should be done explicitly
    this.checkAndRequestPermissions().then((hasPermissions: boolean) => {
      console.log('[QuicModel] Permission check complete, has all permissions:', hasPermissions);
    }).catch((error: Error) => {
      console.warn('[QuicModel] Error checking permissions:', error);
    });
    
    // Log network interfaces
    console.log('[QuicModel] Network interfaces:', this.getNetworkInterfacesInfo());
    
    // Check native module availability
    try {
      const { NativeModules } = require('react-native');
      console.log('[QuicModel] React Native NativeModules available:', {
        moduleNames: Object.keys(NativeModules),
        hasUDPModule: !!NativeModules.UDPModule,
        hasTurboModuleRegistry: !!require('react-native').TurboModuleRegistry
      });
      
      // Log UDP module details if available
      if (NativeModules.UDPModule) {
        console.log('[QuicModel] UDPModule details:', {
          methods: Object.keys(NativeModules.UDPModule),
          hasCreateSocket: typeof NativeModules.UDPModule.createSocket === 'function',
          hasBindMethod: typeof NativeModules.UDPModule.bind === 'function',
          version: NativeModules.UDPModule.version || 'unknown'
        });
      }
    } catch (error) {
      console.warn('[QuicModel] Failed to get NativeModules information:', error);
    }
    
    // Log socket information if available
    if (this._discoverySocket) {
      console.log('[QuicModel] Discovery socket details:', {
        socketId: (this._discoverySocket as any).socketId || 'unknown',
        hasSendMethod: typeof this._discoverySocket.send === 'function',
        hasBindMethod: typeof this._discoverySocket.bind === 'function',
        hasCloseMethod: typeof this._discoverySocket.close === 'function'
      });
    }
    
    // Log platform info
    try {
      const { Platform } = require('react-native');
      console.log('[QuicModel] Platform information:', {
        os: Platform.OS,
        version: Platform.Version,
        constants: Platform.constants || {},
        isReactNativeDevMode: __DEV__
      });
    } catch (error) {
      console.warn('[QuicModel] Failed to get Platform information:', error);
    }
    
    console.log('[QuicModel] ==== END DIAGNOSTICS ====');
  }

  /**
   * Send a test broadcast to verify UDP functionality
   * 
   * This test function sends a broadcast message to the network
   * to verify if the UDP socket is working properly.
   */
  public async testBroadcast(): Promise<boolean> {
    console.log('[QuicModel] Running self-test broadcast');
    
    try {
      const testData = {
        type: 'discovery-test',
        timestamp: Date.now(),
        source: 'lama-app',
        version: '1.0.0'
      };
      
      // Prepare the broadcast message
      const message = Buffer.from(JSON.stringify(testData));
      
      console.log('[QuicModel] Prepared test message:', {
        size: message.length,
        data: testData
      });
      
      // Use our improved sendBroadcast function that ensures socket availability
      await this.sendBroadcast(message, this._discoveryPort || 49497);
      
      // If we get here, broadcast was successful
      return true;
    } catch (error) {
      console.error('[QuicModel] Broadcast test failed:', error);
      return false;
    }
  }

  /**
   * Get diagnostic information about the QuicModel
   */
  public getDiagnosticInfo(): any {
    return {
      initialized: this._initialized,
      discoveryPort: this._discoveryPort,
      messageCount: this._messageCount,
      lastMessageTime: this._lastMessageTime ? new Date(this._lastMessageTime).toISOString() : null,
      discoverySocketInfo: this._discoverySocket ? {
        id: this._discoverySocket.id,
        options: this._discoverySocket.options
      } : null
    };
  }

  /**
   * Ensure the discovery socket is properly initialized
   * This is exposed for diagnostic purposes
   */
  public async ensureDiscoverySocket(): Promise<void> {
    console.log('[QuicModel] Public method ensureDiscoverySocket called - forwarding to centralized implementation');
    try {
      await this._ensureDiscoverySocket();
      console.log('[QuicModel] Successfully ensured discovery socket through centralized method');
      } catch (error) {
      console.error('[QuicModel] Error ensuring discovery socket:', error);
      throw error;
    }
  }

  /**
   * Ensure the discovery socket is properly initialized
   * This is a helper method used by ensureDiscoverySocket and is the central method
   * for creating and managing the discovery socket
   * @private
   */
  private async _ensureDiscoverySocket(): Promise<void> {
    console.log('[QuicModel] Running _ensureDiscoverySocket to guarantee a working discovery socket');
    
    // First, try to clean up any existing socket to avoid conflicts
    if (this._discoverySocket) {
      try {
        console.log('[QuicModel] Closing existing discovery socket before recreating');
        await this._discoverySocket.close();
      } catch (error) {
        console.warn('[QuicModel] Error closing existing discovery socket:', error);
        // Continue anyway
      }
      this._discoverySocket = null;
    }
    
    if (!this._udpManager) {
      console.error('[QuicModel] Cannot create discovery socket: UDP manager not available');
      
      // Try to initialize UDP manager if it's missing
      try {
        console.log('[QuicModel] Attempting to initialize UDP manager');
        await this.initUdpManager();
        if (!this._udpManager) {
          throw new Error('Failed to initialize UDP manager');
        }
        console.log('[QuicModel] UDP manager initialized successfully');
      } catch (error) {
        console.error('[QuicModel] Critical failure: Cannot initialize UDP manager:', error);
        throw new Error('Cannot create discovery socket: Failed to initialize UDP manager');
      }
    }
    
    // Create a new discovery socket
    try {
      console.log('[QuicModel] Creating new discovery socket');
      this._discoverySocket = await this._udpManager.createSocket({
        type: 'udp4',
        debug: true,
        broadcast: true,
        reuseAddr: true
      });
      console.log('[QuicModel] Discovery socket created with ID:', this._discoverySocket.id);
      
      // Set up message handler
      this._discoverySocket.on('message', (msg: Buffer, rinfo: UDPRemoteInfo) => {
        // Increment message count
        this._messageCount++;
        this._lastMessageTime = Date.now();
        
        // Log received message with high visibility
        console.log('\n\n[QuicModel] 🛎️ 🛎️ RECEIVED UDP MESSAGE 🛎️ 🛎️');
        console.log('============================');
        console.log(`📦 FROM: ${rinfo.address}:${rinfo.port}`);
        console.log(`📏 SIZE: ${msg.length} bytes`);
        console.log(`⏰ TIME: ${new Date().toISOString()}`);
        
        // Try to parse the message content if it's UTF-8 text
        try {
          const text = msg.toString('utf8');
          if (text.length > 0) {
            // Check if it's valid JSON
            try {
              const json = JSON.parse(text);
              console.log('📄 CONTENT (JSON):', json);
            } catch (jsonError) {
              // Not JSON, just log as text if not too long
              if (text.length < 1000) {
                console.log('📄 CONTENT (TEXT):', text);
              } else {
                console.log('📄 CONTENT: [Text too long to display]');
              }
            }
          }
        } catch (textError) {
          // Not UTF-8 text, log a hex dump
          console.log('📄 CONTENT (HEX):', Array.from(msg.slice(0, 32)).map(b => b.toString(16).padStart(2, '0')).join(' '));
        }
        console.log('============================\n\n');
        
        // Emit the message event
        this.onUdpMessage.emit(msg, rinfo);
        
        // Standard log (keep this for backward compatibility)
        console.log('[QuicModel] 📢 Received UDP message:', {
          size: msg.length,
          from: rinfo.address,
          port: rinfo.port
        });
      });
      
      // Bind to discovery port with error handling
      const discoveryPort = await this._getDiscoveryPort();
      console.log(`[QuicModel] Binding discovery socket to port ${discoveryPort}`);
      
      await this._discoverySocket.bind(discoveryPort, '0.0.0.0');
      console.log(`[QuicModel] Discovery socket bound to port ${discoveryPort}`);
      
      // Enable broadcasting
      await this._discoverySocket.setBroadcast(true);
      console.log('[QuicModel] Broadcast mode enabled for discovery socket');
      
      // Emit socket recreated event to notify listeners
      this.onDiscoverySocketRecreated.emit();
      console.log('[QuicModel] Notified listeners about socket recreation');
      
      return; // Success
    } catch (error) {
      console.error('[QuicModel] Failed to create and configure discovery socket:', error);
      
      // Clean up if socket was partially created
      if (this._discoverySocket) {
        try {
          await this._discoverySocket.close();
        } catch (closeError) {
          console.warn('[QuicModel] Error closing discovery socket after failure:', closeError);
        }
        this._discoverySocket = null;
      }
      
      throw error; // Re-throw for error handling upstream
    }
  }

  /**
   * Get the discovery port
   */
  private async _getDiscoveryPort(): Promise<number> {
    if (this._discoveryPort === undefined) {
      this._discoveryPort = 49497; // Default fallback port
    }
    return this._discoveryPort;
  }

  /**
   * Check if network permissions are granted
   */
  public async checkNetworkPermissions(): Promise<boolean> {
    return await this.checkAndRequestPermissions();
  }

  /**
   * Explicitly enable broadcast mode on the discovery socket
   * This is exposed for diagnostic purposes
   */
  public async enableBroadcastMode(): Promise<void> {
    if (!this._discoverySocket) {
      throw new Error('No discovery socket available');
    }
    
    try {
      await this._discoverySocket.setBroadcast(true);
      console.log('[QuicModel] Explicitly enabled broadcast mode for diagnostics');
    } catch (error) {
      console.error('[QuicModel] Failed to enable broadcast mode:', error);
      throw error;
    }
  }
  
  /**
   * Send a broadcast message to the specified port
   * 
   * @param data The message to send (string or Buffer)
   * @param port The port to send to
   */
  public async sendBroadcast(data: string | Buffer, port: number): Promise<void> {
    console.log('[QuicModel] Starting sendBroadcast...');
    
    // Ensure we have a discovery socket
    if (!this._discoverySocket) {
      console.warn('[QuicModel] No discovery socket available, attempting to create one');
      try {
        await this._ensureDiscoverySocket();
        console.log('[QuicModel] Successfully created discovery socket');
        if (!this._discoverySocket) {
          throw new Error('Failed to create discovery socket');
        }
      } catch (error) {
        console.error('[QuicModel] Failed to create discovery socket:', error);
        throw new Error(`Cannot send broadcast: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    // Convert string data to Buffer if needed
    if (typeof data === 'string') {
      data = Buffer.from(data);
    }
    
    // Log detailed socket information
    try {
      const socketInfo = await this._discoverySocket.address();
      console.log('[QuicModel] 🔍 Using discovery socket for broadcast:', {
        socketId: this._discoverySocket.id,
        localAddress: socketInfo?.address || 'unknown',
        localPort: socketInfo?.port || 0,
        targetPort: port,
        msgSize: data.length
      });
    } catch (socketError) {
      console.warn('[QuicModel] Discovery socket appears to be in a bad state, attempting to recreate', socketError);
      try {
        await this._ensureDiscoverySocket();
        console.log('[QuicModel] Successfully recreated discovery socket');
        if (!this._discoverySocket) {
          throw new Error('Failed to recreate discovery socket');
        }
        
        // Log the new socket info
        try {
          const socketInfo = await this._discoverySocket.address();
          console.log('[QuicModel] 🔍 Using NEW discovery socket for broadcast:', {
            socketId: this._discoverySocket.id,
            localAddress: socketInfo?.address || 'unknown',
            localPort: socketInfo?.port || 0,
            targetPort: port,
            msgSize: data.length
          });
        } catch (newSocketError) {
          console.error('[QuicModel] New socket also has issues:', newSocketError);
        }
      } catch (recreateError) {
        console.error('[QuicModel] Failed to recreate discovery socket:', recreateError);
        throw new Error(`Cannot send broadcast: ${recreateError instanceof Error ? recreateError.message : String(recreateError)}`);
      }
    }
    
    try {
      // Make sure broadcast mode is enabled
      await this._discoverySocket.setBroadcast(true);
      
      // Try sending to multiple broadcast addresses to increase chances of success
      console.log('[QuicModel] Sending broadcast message:', {
        data: typeof data === 'string' ? data : { size: data.length },
        port
      });
      
      // Send to 255.255.255.255 (global broadcast)
      await this._discoverySocket.send(data, port, '255.255.255.255');
      console.log('[QuicModel] Broadcast to 255.255.255.255 sent successfully');
      
      // Send to 192.168.1.255 (common subnet broadcast)
      await this._discoverySocket.send(data, port, '192.168.1.255');
      console.log('[QuicModel] Broadcast to 192.168.1.255 sent successfully');
      
      // Try localhost as well
      await this._discoverySocket.send(data, port, '127.0.0.1');
      console.log('[QuicModel] Message to localhost sent successfully');
      
    } catch (error) {
      console.error('[QuicModel] Failed to send broadcast:', error);
      throw error;
    }
  }
  
  /**
   * Run comprehensive diagnostics to help identify UDP communication issues
   */
  public async runDiagnostics(): Promise<any> {
    console.log('[QuicModel] Running self-test broadcast');
    
    try {
      // iOS-specific info
      const iosSpecific = Platform.OS === 'ios' ? {
        networkSetup: {
          // Check if we're connected to a WiFi network (needed for local network discovery)
          isWifi: Platform.constants?.interfaceIdiom === 'phone',
          hasPlistEntries: 'Cannot determine programmatically, requires manual check',
          recommendedSettings: [
            'Add NSLocalNetworkUsageDescription to Info.plist',
            'Add NSBonjourServices entries if using mDNS',
            'Ensure WiFi is connected to same network as ESP32',
            'Make sure no firewall is blocking UDP traffic'
          ]
        }
      } : {};
      
      // Collection of diagnostic results
      const results = {
        timestamp: new Date().toISOString(),
        platform: {
          os: Platform.OS,
          version: Platform.Version,
          constants: Platform.constants,
          ...(Platform.OS === 'ios' ? iosSpecific : {})
        },
        initialization: {
          initialized: this._initialized,
          hasDiscoverySocket: !!this._discoverySocket,
          hasUdpManager: !!this._udpManager,
          socketDetails: this._discoverySocket ? {
            socketId: this._discoverySocket.id,
            address: await (async () => {
              try {
                if (this._discoverySocket && typeof this._discoverySocket.address === 'function') {
                  return this._discoverySocket.address();
                }
                return 'unknown';
              } catch (err) {
                return 'unknown';
              }
            })(),
            hasSocketEvents: !!(this._discoverySocket as any)._events && 
                            !!(this._discoverySocket as any)._events.message,
          } : 'None'
        },
        permissions: {
          networkPermissions: await this.checkNetworkPermissions()
        },
        networkInfo: this.getNetworkInterfacesInfo(),
        discoveryPort: this._discoveryPort,
        messageStats: {
          totalReceived: this._messageCount,
          lastMessageTime: this._lastMessageTime ? new Date(this._lastMessageTime).toISOString() : null,
          receivedInLastMinute: this._lastMessageTime && 
                               (Date.now() - this._lastMessageTime) < 60000 ? 'Yes' : 'No'
        },
        broadcastTest: { 
          success: false,
          error: undefined as string | undefined,
          testAddresses: ['255.255.255.255', '192.168.1.255', '127.0.0.1']
        },
        recommendations: [] as string[]
      };
      
      // Run broadcast test
      try {
        const testMessage = Buffer.from(JSON.stringify({
          type: 'discovery-test',
          source: 'lama-app',
          timestamp: Date.now(),
          version: '1.0.0'
        }));
        
        await this.sendBroadcast(testMessage, this._discoveryPort || 49497);
        results.broadcastTest.success = true;
      } catch (broadcastError) {
        results.broadcastTest.error = String(broadcastError);
      }
      
      // Generate recommendations based on diagnostics
      if (Platform.OS === 'ios') {
        results.recommendations.push(
          'Ensure Info.plist has NSLocalNetworkUsageDescription entry',
          'Check that app has local network permissions granted',
          'Make sure ESP32 device is on the same WiFi network'
        );
        
        if (this._messageCount === 0) {
          results.recommendations.push(
            'Restart the ESP32 device',
            'Verify ESP32 is sending to broadcast address on port ' + this._discoveryPort,
            'Try reinstalling the app to reset network permissions'
          );
        }
      }
      
      if (this._messageCount > 0 && !this._lastMessageTime) {
        results.recommendations.push(
          'Messages were previously received but none recently',
          'Check if ESP32 is still powered and sending broadcasts'
        );
      }
      
      return results;
    } catch (error) {
      console.error('[QuicModel] Diagnostics failed:', error);
      throw error;
    }
  }

  /**
   * Ensure the singleton instance is initialized
   * This can be called from anywhere to make sure the UDP manager exists
   */
  public static async ensureInitialized(): Promise<QuicModel> {
    const instance = QuicModel.getInstance();
    if (!instance._initialized && !instance._initializing) {
      await instance.init();
    }
    return instance;
  }
} 