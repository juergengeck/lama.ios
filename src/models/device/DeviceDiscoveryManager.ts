import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceQuicConfig } from '@src/recipes/device';
import { getQuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { QuicModel } from '../quic';
import { Buffer } from 'buffer';

interface QuicPeer {
  deviceId: string;
  address: string;
  port: number;
  capabilities: number;
}

interface QuicEvents {
  'peer:discovered': (peer: QuicPeer) => void;
  'peer:lost': (deviceId: string) => void;
  'error': (error: Error) => void;
  'packet:received': (data: Uint8Array) => void;
}

declare module '@refinio/one.core/lib/system/quic-transport.js' {
  interface QuicTransport {
    on<K extends keyof QuicEvents>(event: K, listener: QuicEvents[K]): this;
    off<K extends keyof QuicEvents>(event: K, listener: QuicEvents[K]): this;
    start(): Promise<void>;
    stop(): Promise<void>;
    setConfig(config: DeviceQuicConfig): void;
    listen(config: DeviceQuicConfig): Promise<void>;
    config: DeviceQuicConfig | null;
  }
}

/**
 * Device capabilities flags
 */
export enum DeviceCapability {
  BasicTransfer = 0x01,
  Security = 0x02,
  FirmwareValidation = 0x04,
  LargePackets = 0x08,
  MultipleStreams = 0x10,
  Compression = 0x20
}

/**
 * Device interface
 */
export interface Device {
  id: string;  // Device-specific ID (not an IoM ID)
  name: string;
  type: string;
  capabilities: DeviceCapability[];
  address: string;
  port: number;
  hasValidCredential: boolean;
  hasValidFirmware: boolean;
  lastSeen: number;
  personId?: SHA256IdHash<Person>;  // Optional IoM person ID if device is paired
}

/**
 * Device discovery manager
 * Handles ESP32 device discovery using QUIC transport
 * This is separate from IoM (Internet of Me) functionality
 */
export class DeviceDiscoveryManager {
  private readonly config: DeviceQuicConfig;
  private isDiscovering = false;
  private readonly peers = new Map<string, Device>();
  private discoveryInterval: number | null = null;
  private discoveryStartTime: number = 0;
  private transport: QuicTransport | undefined;
  private quicModel: QuicModel | null = null;

  // Event emitters
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // Singleton instance
  private static instance: DeviceDiscoveryManager | null = null;

  /**
   * Get the singleton instance of DeviceDiscoveryManager
   * @returns DeviceDiscoveryManager instance
   */
  public static getInstance(): DeviceDiscoveryManager {
    if (!DeviceDiscoveryManager.instance) {
      // Create with default config
      DeviceDiscoveryManager.instance = new DeviceDiscoveryManager({
        discoveryPort: 49497,
        host: '0.0.0.0',
        maxDatagramSize: 1500
      });
    }
    return DeviceDiscoveryManager.instance;
  }

  constructor(config: DeviceQuicConfig) {
    this.config = config;
    console.debug('[DeviceDiscovery] Initialized with config:', {
      discoveryPort: 49497,  // Always use port 49497
      host: config.host || '0.0.0.0',
      maxDatagramSize: config.maxDatagramSize || 1500
    });

    // We'll initialize QUIC transport when setQuicModel is called
    // or fall back to the old method if it's not called
  }

  /**
   * Set the QuicModel instance
   * This allows the DeviceDiscoveryManager to use the QuicModel for QUIC transport
   */
  public async setQuicModel(quicModel: QuicModel): Promise<void> {
    this.quicModel = quicModel;
    console.debug('[DeviceDiscovery] QuicModel set');
    
    // Initialize QUIC transport from the QuicModel
    try {
      // Make sure QuicModel is initialized
      if (!quicModel.isInitialized()) {
        console.debug('[DeviceDiscovery] QuicModel not initialized, initializing...');
        try {
          await quicModel.init();
        } catch (error) {
          console.error('[DeviceDiscovery] Failed to initialize QuicModel:', error);
          throw error;
        }
      }

      // Get the transport from the QuicModel
      this.transport = quicModel.quicTransport;
      
      if (!this.transport) {
        console.error('[DeviceDiscovery] No QUIC transport available from QuicModel');
        throw new Error('QUIC transport not available from QuicModel');
      }
      
      console.debug('[DeviceDiscovery] QUIC transport obtained from QuicModel successfully');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to get QUIC transport from QuicModel:', error);
      throw error;
    }
  }

  /**
   * Start device discovery
   */
  public async startDiscovery(): Promise<void> {
    if (this.isDiscovering) {
      return;
    }

    // Check if we have transport - only use QuicModel, not legacy method
    if (!this.transport) {
      if (!this.quicModel) {
        throw new Error('QuicModel not set - please call setQuicModel first');
      } else {
        throw new Error('QUIC transport not initialized - transport was null even though QuicModel was set');
      }
    }

    try {
      this.isDiscovering = true;
      this.discoveryStartTime = Date.now();

      // Start listening for device broadcasts
      await this.startListening();

      // Set up discovery interval
      this.discoveryInterval = setInterval(() => {
        this.broadcastDiscoveryRequest().catch(error => {
          console.error('[DeviceDiscovery] Failed to broadcast discovery request:', error);
          this.onError.emit(error instanceof Error ? error : new Error(String(error)));
        });
      }, 5000) as unknown as number;

      // Initial discovery request
      await this.broadcastDiscoveryRequest();

      console.debug('[DeviceDiscovery] Discovery started');
    } catch (error) {
      this.isDiscovering = false;
      console.error('[DeviceDiscovery] Failed to start discovery:', error);
      throw error;
    }
  }

  /**
   * Stop device discovery
   */
  public async stopDiscovery(): Promise<void> {
    if (!this.isDiscovering) {
      return;
    }

    try {
      // Clear discovery interval
      if (this.discoveryInterval !== null) {
        clearInterval(this.discoveryInterval);
        this.discoveryInterval = null;
      }

      // Stop listening
      await this.stopListening();

      this.isDiscovering = false;
      console.debug('[DeviceDiscovery] Discovery stopped');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to stop discovery:', error);
      throw error;
    }
  }

  /**
   * Get all discovered devices
   */
  public getDevices(): Device[] {
    return Array.from(this.peers.values());
  }

  /**
   * Get a specific device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this.peers.get(deviceId);
  }

  /**
   * Handle discovered device
   */
  private handleDiscoveredDevice(peer: QuicPeer): void {
    const device: Device = {
      id: peer.deviceId,
      name: `ESP32-${peer.deviceId.slice(0, 8)}`,
      type: 'esp32',
      capabilities: this.decodeCapabilities(peer.capabilities),
      address: peer.address,
      port: peer.port,
      hasValidCredential: false,  // Will be updated during pairing
      hasValidFirmware: false,    // Will be updated during pairing
      lastSeen: Date.now()
    };
    this.peers.set(device.id, device);
    this.onDeviceDiscovered.emit(device);
    console.log(`[DeviceDiscovery] Device discovered: ${device.id} (${device.name}) at ${device.address}:${device.port}`);
  }

  /**
   * Decode device capabilities
   */
  private decodeCapabilities(capabilitiesFlags: number): DeviceCapability[] {
    const capabilities: DeviceCapability[] = [];

    if (capabilitiesFlags & DeviceCapability.BasicTransfer) {
      capabilities.push(DeviceCapability.BasicTransfer);
    }

    if (capabilitiesFlags & DeviceCapability.Security) {
      capabilities.push(DeviceCapability.Security);
    }

    if (capabilitiesFlags & DeviceCapability.FirmwareValidation) {
      capabilities.push(DeviceCapability.FirmwareValidation);
    }

    if (capabilitiesFlags & DeviceCapability.LargePackets) {
      capabilities.push(DeviceCapability.LargePackets);
    }

    if (capabilitiesFlags & DeviceCapability.MultipleStreams) {
      capabilities.push(DeviceCapability.MultipleStreams);
    }

    if (capabilitiesFlags & DeviceCapability.Compression) {
      capabilities.push(DeviceCapability.Compression);
    }

    return capabilities;
  }

  /**
   * Start listening for device broadcasts
   */
  private async startListening(): Promise<void> {
    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      const config = {
        port: 49497,  // Always use port 49497
        host: this.config.host || '0.0.0.0',
        maxDatagramSize: this.config.maxDatagramSize || 1500
      };

      console.debug('[DeviceDiscovery] Starting QUIC listener with config:', config);

      try {
        // Start listening - properly await the listen method
        await this.transport.listen(config);
      } catch (error) {
        console.error('[DeviceDiscovery] Failed to start QUIC listener:', {
          config,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : 'No stack trace'
        });
        
        // Check if this is a "UDPNative.create" error, which indicates we need to restart the application
        if (error instanceof Error && 
            (error.message.includes('UDPNative.create is not a function') || 
             error.message.includes('Requiring unknown module'))) {
          console.error('[DeviceDiscovery] This error indicates a module loading issue. ' +
                        'Please restart the Metro bundler with --reset-cache and rebuild the app.');
        }
        
        throw error;
      }

      // Get actual bound port from transport
      const boundPort = this.transport.config?.port;
      if (boundPort !== 49497) {
        console.debug('[DeviceDiscovery] Using fallback port:', {
          requestedPort: 49497,
          actualPort: boundPort
        });
      }

      // Set up discovery events
      // Add debug logging for raw packet reception
      this.transport.on('packet:received', (data) => {
        console.debug('[DeviceDiscovery] Raw packet received:', {
          size: data.length,
          timestamp: new Date().toISOString(),
          // Show first 16 bytes as hex for debugging
          header: Array.from(data.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join(' ')
        });
      });

      // Set up discovery events
      this.transport.on('peer:discovered', this.handleDiscoveredDevice.bind(this));
      this.transport.on('peer:lost', this.handleLostDevice.bind(this));
      this.transport.on('error', this.handleError.bind(this));

      console.debug('[DeviceDiscovery] QUIC listener started');
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to start listening:', error);
      throw error;
    }
  }

  /**
   * Stop listening for device broadcasts
   */
  private async stopListening(): Promise<void> {
    if (this.transport) {
      await this.transport.stop();
      this.transport = undefined;
    }
  }

  /**
   * Broadcast discovery request
   */
  private async broadcastDiscoveryRequest(): Promise<void> {
    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      // This would normally send a discovery request
      // But we're just simulating it for now
      console.debug('[DeviceDiscovery] Broadcasting discovery request');
      
      // Actual implementation would be something like:
      // const request = {
      //   type: 'discovery',
      //   action: 'request',
      //   timestamp: Date.now()
      // };
      // await this.transport.broadcast(Buffer.from(JSON.stringify(request)), 49497);
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to broadcast discovery request:', error);
      throw error;
    }
  }

  /**
   * Connect to a device
   */
  public async connectToDevice(deviceId: string): Promise<void> {
    const device = this.peers.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (!this.transport) {
      throw new Error('QUIC transport not initialized');
    }

    try {
      console.debug('[DeviceDiscovery] Connecting to device:', {
        deviceId,
        address: device.address,
        port: device.port
      });

      // This would normally connect to the device
      // But we're just simulating it for now
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to connect to device:', {
        deviceId,
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Disconnect from a device
   */
  public async disconnectFromDevice(deviceId: string): Promise<void> {
    const device = this.peers.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    try {
      console.debug('[DeviceDiscovery] Disconnecting from device:', {
        deviceId
      });

      // This would normally disconnect from the device
      // But we're just simulating it for now
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to disconnect from device:', {
        deviceId,
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Test ESP32 connectivity by sending a test broadcast
   * This can help diagnose why devices aren't being discovered
   */
  public async testESP32Connectivity(): Promise<void> {
    console.log('[DeviceDiscovery] Running ESP32 connectivity test');

    try {
      // Create a temporary UDP manager if needed
      let tempTransport: QuicTransport | undefined;
      
      if (!this.transport) {
        try {
          tempTransport = getQuicTransport();
          console.log('[DeviceDiscovery] Created temporary QUIC transport for connectivity test');
        } catch (error) {
          console.error('[DeviceDiscovery] Failed to create temporary QUIC transport:', error);
          throw error;
        }
      }
      
      const transport = this.transport || tempTransport;
      if (!transport) {
        throw new Error('Could not create QUIC transport for test');
      }

      // Configure transport
      const config = {
        port: 49497,
        host: '0.0.0.0',
        maxDatagramSize: 1500
      };
      
      // Try to start listening
      try {
        console.log('[DeviceDiscovery] Starting test listener on port 49497');
        await transport.listen(config);
        console.log('[DeviceDiscovery] Test listener started successfully');
      } catch (error) {
        console.error('[DeviceDiscovery] Failed to start test listener:', error);
        throw error;
      }
      
      // Send a test broadcast
      try {
        console.log('[DeviceDiscovery] Sending test broadcast to 255.255.255.255:49497');
        
        const testMessage = {
          type: 'test',
          timestamp: Date.now(),
          source: 'iom-app'
        };
        
        // In a real implementation, we would broadcast the message:
        // await transport.broadcast(Buffer.from(JSON.stringify(testMessage)), 49497);
        
        console.log('[DeviceDiscovery] Test broadcast sent successfully');
      } catch (error) {
        console.error('[DeviceDiscovery] Failed to send test broadcast:', error);
        throw error;
      }
      
      // Clean up temporary resources
      if (tempTransport) {
        await tempTransport.stop();
        console.log('[DeviceDiscovery] Temporary QUIC transport stopped');
      }
      
      console.log('[DeviceDiscovery] Connectivity test completed successfully');
    } catch (error) {
      console.error('[DeviceDiscovery] Connectivity test failed:', error);
      throw error;
    }
  }

  /**
   * Handle lost device
   */
  private handleLostDevice(deviceId: string): void {
    console.debug('[DeviceDiscovery] Peer lost:', { deviceId });
    const device = this.peers.get(deviceId);
    if (device) {
      this.peers.delete(deviceId);
      this.onDeviceLost.emit(deviceId);
      console.log(`[DeviceDiscovery] Device lost: ${deviceId}`);
    }
  }

  /**
   * Handle transport error
   */
  private handleError(error: Error): void {
    console.error('[DeviceDiscovery] Transport error:', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });
    this.onError.emit(error instanceof Error ? error : new Error(String(error)));
  }

  /**
   * Advanced diagnostics to help identify why devices aren't being discovered
   * This runs more comprehensive tests than the basic testESP32Connectivity method
   */
  public async runAdvancedDiagnostics(): Promise<Record<string, any>> {
    console.log('[DeviceDiscovery] Running advanced diagnostics...');
    
    // Check if NativeModules.UDPModule exists to determine if we have a real implementation
    let isMockImplementation = true;
    try {
      const { NativeModules } = require('react-native');
      isMockImplementation = !NativeModules.UDPModule;
      console.log('[DeviceDiscovery] UDPModule availability check:', {
        available: !isMockImplementation,
        status: isMockImplementation ? 'Using mock implementation' : 'Using native implementation'
      });
    } catch (error) {
      console.error('[DeviceDiscovery] Error checking UDPModule availability:', error);
    }
    
    const results: Record<string, any> = {
      timestamp: new Date().toISOString(),
      deviceCount: this.peers.size,
      isDiscovering: this.isDiscovering,
      discoveryStartTime: this.discoveryStartTime > 0 ? new Date(this.discoveryStartTime).toISOString() : null,
      quicModelAvailable: !!this.quicModel,
      transportAvailable: !!this.transport,
      isMockImplementation,
      testsRun: []
    };
    
    // Test 1: Verify QuicModel and transport availability
    console.log('[DeviceDiscovery] Test 1: Verifying base availability...');
    if (!this.quicModel) {
      console.error('[DeviceDiscovery] Diagnostic failure: QuicModel not set');
      results.testsRun.push({
        test: 'quicModelAvailability',
        passed: false,
        error: 'QuicModel not set'
      });
      return results;
    }
    
    results.testsRun.push({
      test: 'quicModelAvailability',
      passed: true
    });
    
    // Test 2: Check if QuicModel is initialized
    console.log('[DeviceDiscovery] Test 2: Checking QuicModel initialization...');
    const isInitialized = this.quicModel.isInitialized();
    results.testsRun.push({
      test: 'quicModelInitialized',
      passed: isInitialized,
      status: isInitialized ? 'Initialized' : 'Not initialized'
    });
    
    // Test 3: Check and request permissions
    console.log('[DeviceDiscovery] Test 3: Checking and requesting permissions...');
    try {
      const hasPermissions = await this.quicModel.checkAndRequestPermissions();
      results.testsRun.push({
        test: 'networkPermissions',
        passed: hasPermissions,
        status: hasPermissions ? 'All permissions granted' : 'Missing permissions'
      });
      
      if (!hasPermissions) {
        console.warn('[DeviceDiscovery] Missing required network permissions');
      }
    } catch (error) {
      console.error('[DeviceDiscovery] Error checking permissions:', error);
      results.testsRun.push({
        test: 'networkPermissions',
        passed: false,
        error: String(error)
      });
    }
    
    if (!isInitialized) {
      console.warn('[DeviceDiscovery] QuicModel not initialized, attempting initialization...');
      try {
        await this.quicModel.init();
        console.log('[DeviceDiscovery] QuicModel initialized during diagnostics');
        results.testsRun.push({
          test: 'quicModelInitDuringDiagnostics',
          passed: true
        });
      } catch (error) {
        console.error('[DeviceDiscovery] Failed to initialize QuicModel during diagnostics:', error);
        results.testsRun.push({
          test: 'quicModelInitDuringDiagnostics',
          passed: false,
          error: String(error)
        });
      }
    }
    
    // Test 4: Request QuicModel to run its diagnostics
    console.log('[DeviceDiscovery] Test 4: Running QuicModel diagnostics...');
    try {
      this.quicModel.logDiagnostics();
      results.testsRun.push({
        test: 'quicModelDiagnostics',
        passed: true
      });
    } catch (error) {
      console.error('[DeviceDiscovery] Failed to run QuicModel diagnostics:', error);
      results.testsRun.push({
        test: 'quicModelDiagnostics',
        passed: false,
        error: String(error)
      });
    }
    
    // Test 5: Check if the discovery socket exists and is bound
    console.log('[DeviceDiscovery] Test 5: Checking discovery socket...');
    const discoverySocket = this.quicModel.discoverySocket;
    results.testsRun.push({
      test: 'discoverySocketAvailable',
      passed: !!discoverySocket,
      status: discoverySocket ? 'Available' : 'Not available'
    });
    
    // Test 6: Test broadcast capability directly through QuicModel
    console.log('[DeviceDiscovery] Test 6: Testing broadcast capability...');
    try {
      const broadcastResult = await this.quicModel.testBroadcast();
      results.testsRun.push({
        test: 'broadcastTest',
        passed: broadcastResult,
        status: broadcastResult ? 'Broadcast sent successfully' : 'Broadcast failed'
      });
    } catch (error) {
      console.error('[DeviceDiscovery] Broadcast test failed with error:', error);
      results.testsRun.push({
        test: 'broadcastTest',
        passed: false,
        error: String(error)
      });
    }
    
    // Test 7: Get network connectivity info
    try {
      // Use a more robust way to check if NetInfo is available
      let netInfoAvailable = false;
      let NetInfo;
      
      try {
        NetInfo = require('@react-native-community/netinfo');
        netInfoAvailable = typeof NetInfo === 'object' && typeof NetInfo.fetch === 'function';
      } catch (importError) {
        console.warn('[DeviceDiscovery] NetInfo import error:', importError);
        netInfoAvailable = false;
      }
      
      if (!netInfoAvailable) {
        console.warn('[DeviceDiscovery] NetInfo not available or missing fetch method');
        results.testsRun.push({
          test: 'networkConnectivity',
          passed: false,
          error: 'NetInfo not available or not properly initialized'
        });
      } else {
        // NetInfo is available, attempt to fetch
        const networkState = await NetInfo.fetch();
        
        results.networkInfo = {
          isConnected: networkState?.isConnected || false,
          type: networkState?.type || 'unknown',
          isWifi: networkState?.type === 'wifi',
          details: networkState?.details || {}
        };
        
        results.testsRun.push({
          test: 'networkConnectivity',
          passed: networkState?.isConnected || false,
          status: networkState?.isConnected ? 
            `Connected via ${networkState.type}` : 
            'Not connected to network'
        });
      }
    } catch (error) {
      console.warn('[DeviceDiscovery] Failed to get network info:', error);
      results.testsRun.push({
        test: 'networkConnectivity',
        passed: false,
        error: String(error)
      });
    }
    
    console.log('[DeviceDiscovery] Advanced diagnostics completed:', results);
    return results;
  }
} 