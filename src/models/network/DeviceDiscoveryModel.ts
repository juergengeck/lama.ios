/**
 * DeviceDiscoveryModel - Manages device discovery using the new DiscoveryProtocol.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import Debug from 'debug';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';

// Import new DiscoveryProtocol and related interfaces
import { DiscoveryProtocol } from './discovery/DiscoveryProtocol';
import type { DiscoveryConfig } from './discovery/DiscoveryProtocol';
// Use Device from interfaces.ts, which now includes hasValidCredential
import type { Device, IQuicTransport, NetworkServiceType } from './interfaces'; 

// Import from setup.ts for service type constants
import { DISCOVERY_SERVICE_TYPE } from './setup';

// Import CredentialVerifier for integration
import { CredentialVerifier } from './credentials/CredentialVerifier';
import type { CredentialVerifierConfig, Credential } from './credentials/CredentialVerifier';

// Import QuicModel to get the transport
import { QuicModel } from './QuicModel';

// Import DeviceSettingsService for configuration
import type { DeviceSettingsService } from '@src/services/DeviceSettingsService';

const debug = Debug('one:discovery:model');

// No longer need to export Device here as it's imported and used directly

/**
 * Configuration for DeviceDiscoveryModel
 * Extends DiscoveryConfig and adds fields for CredentialVerifier timeouts
 */
export interface DeviceDiscoveryModelConfig extends Partial<DiscoveryConfig> {
  ownDeviceId?: string; 
  ownDeviceName?: string;
  ownDeviceType?: string;
  ownCapabilities?: string[];
  ownVersion?: string;
  // Fields for CredentialVerifier timeouts, can be passed through config
  challengeTimeout?: number;
  credentialTtl?: number;
}

// Use React Native's EventEmitter instead of Node.js events
class EventEmitter {
  private listeners: Map<string, Function[]> = new Map();
  
  emit(event: string, ...args: any[]): boolean {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.forEach(listener => listener(...args));
      return true;
    }
    return false;
  }
  
  on(event: string, listener: Function): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
    return this;
  }
  
  addListener = this.on;
  
  once(event: string, listener: Function): this {
    const onceWrapper = (...args: any[]) => {
      this.removeListener(event, onceWrapper);
      listener(...args);
    };
    return this.on(event, onceWrapper);
  }
  
  removeListener(event: string, listener: Function): this {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      const index = eventListeners.indexOf(listener);
      if (index > -1) {
        eventListeners.splice(index, 1);
      }
    }
    return this;
  }
  
  removeAllListeners(event?: string): this {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
    return this;
  }
}

/**
 * DeviceDiscoveryModel - Refactored to use DiscoveryProtocol and CredentialVerifier
 */
export class DeviceDiscoveryModel extends Model {
  private _discoveryProtocol: DiscoveryProtocol | null = null;
  private _credentialVerifier: CredentialVerifier | null = null;
  private _quicModel: QuicModel | null = null;
  private _transport: IQuicTransport | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _isDiscovering: boolean = false; 
  private _forciblyDisabled: boolean = false;

  private _config: DeviceDiscoveryModelConfig;
  
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onDiscoveryStarted = new OEvent<() => void>();
  public readonly onDiscoveryStopped = new OEvent<() => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  
  private static _instance: DeviceDiscoveryModel | null = null;
  
  private _appOwnDeviceId: string = ''; 
  private _appOwnHexSecretKey: string = ''; 
  private _appOwnHexPublicKey: string = ''; 

  private constructor(config?: DeviceDiscoveryModelConfig) {
    super();
    // Merge provided config with defaults for DeviceDiscoveryModel and its sub-components
    const defaultConfig: Partial<DeviceDiscoveryModelConfig> = {
      ownDeviceId: `lama-device-${Math.random().toString(36).substring(2, 12)}`,
      ownDeviceName: 'Lama App Device',
      ownDeviceType: 'application',
      ownCapabilities: ['control', 'data-sync'],
      ownVersion: '1.0.0',
      discoveryPort: 49497,
      discoveryInterval: 5000,
      maxAge: 30000,
      broadcastAddress: '255.255.255.255',
      challengeTimeout: 30000,
      credentialTtl: 86400000,
    };
    this._config = { ...defaultConfig, ...config } as DeviceDiscoveryModelConfig;
    
    // Initialize device identity and credentials - real keys come from TrustModel via setOwnIdentity()
    this._appOwnDeviceId = 'lama-device-' + Math.random().toString(36).substr(2, 10);
    this._appOwnHexSecretKey = ''; // Will be set by TrustModel via setOwnIdentity()
    this._appOwnHexPublicKey = '';  // Will be set by TrustModel via setOwnIdentity()

    debug('Created DeviceDiscoveryModel with config %o', this._config);
  }

  public static getInstance(config?: DeviceDiscoveryModelConfig): DeviceDiscoveryModel {
    if (!DeviceDiscoveryModel._instance) {
      DeviceDiscoveryModel._instance = new DeviceDiscoveryModel(config);
    }
    return DeviceDiscoveryModel._instance;
  }
  
  public setOwnIdentity(deviceId: string, hexSecretKey: string, hexPublicKey: string): void {
    this._appOwnDeviceId = deviceId;
    this._appOwnHexSecretKey = hexSecretKey;
    this._appOwnHexPublicKey = hexPublicKey;
    debug('Own identity set for DeviceDiscoveryModel and its sub-components.');
    // Update the specific config field that DiscoveryProtocol uses for its own deviceId
    if (this._config) { // Ensure _config is initialized
        this._config.deviceId = deviceId; 
    }
    
    // Now create CredentialVerifier with real keys
    if (this._transport && !this._credentialVerifier) {
      const credentialVerifierConfig: CredentialVerifierConfig = {
        deviceId: this._appOwnDeviceId, 
        secretKey: this._appOwnHexSecretKey, 
        publicKey: this._appOwnHexPublicKey, 
        challengeTimeout: this._config.challengeTimeout!, 
        credentialTtl: this._config.credentialTtl!, 
      };
      console.log('[DeviceDiscoveryModel] Creating CredentialVerifier with real keys from TrustModel');
      this._credentialVerifier = new CredentialVerifier(credentialVerifierConfig, this._transport);
      
      // Initialize CredentialVerifier and set up event listeners
      this._credentialVerifier.init().then(() => {
        console.log('[DeviceDiscoveryModel] CredentialVerifier initialized successfully with real keys');
        
        // Set up event listeners
        this._credentialVerifier!.onCredentialVerified.listen(this.handleCredentialVerified.bind(this));
        this._credentialVerifier!.onCredentialRejected.listen(this.handleCredentialRejected.bind(this));
        this._credentialVerifier!.onError.listen((err) => this.onError.emit(err));
      }).catch(credentialError => {
        console.error('[DeviceDiscoveryModel] Failed to initialize CredentialVerifier with real keys:', credentialError);
        this.onError.emit(credentialError);
      });
    }
  }

  public setQuicModel(quicModel: QuicModel): void {
    this._quicModel = quicModel;
    this._transport = this._quicModel.getTransport();
    debug('QuicModel set, transport obtained.');
  }

  public setSettingsService(settingsService: DeviceSettingsService): void {
    console.log('[DeviceDiscoveryModel] Setting up settings service listener');
    settingsService.onSettingsChanged.listen(() => {
      const settings = settingsService.getSettings();
      if (settings) {
        console.log(`[DeviceDiscoveryModel] Settings changed: discoveryEnabled=${settings.discoveryEnabled}`);
        this.handleExternalSettingsChange(settings.discoveryEnabled);
      }
    });
    const currentSettings = settingsService.getSettings();
    this._forciblyDisabled = !(currentSettings?.discoveryEnabled === true);
    console.log(`[DeviceDiscoveryModel] Initialized with discovery settings: enabled=${!this._forciblyDisabled}`);
    debug(`Initialized with discovery settings: enabled=${!this._forciblyDisabled}`);
  }
  
  private handleExternalSettingsChange(discoveryEnabled: boolean): void {
    debug(`Handling external settings change: discoveryEnabled = ${discoveryEnabled}`);
    console.log(`[DeviceDiscoveryModel] Handling external settings change: discoveryEnabled = ${discoveryEnabled}`);
    const previouslyDisabled = this._forciblyDisabled;
    this._forciblyDisabled = !discoveryEnabled;

    if (previouslyDisabled !== this._forciblyDisabled) {
      if (this._forciblyDisabled && this._isDiscovering) {
        console.log('[DeviceDiscoveryModel] Settings disabled discovery, stopping...');
        this.stopDiscovery().catch(err => {
          console.error('[DeviceDiscoveryModel] Error stopping discovery after settings change:', err);
          this.onError.emit(err);
        });
      } else if (!this._forciblyDisabled && this._initialized && !this._isDiscovering) {
        console.log('[DeviceDiscoveryModel] Settings enabled discovery, starting...');
        this.startDiscovery().catch(err => {
          console.error('[DeviceDiscoveryModel] Error starting discovery after settings change:', err);
          this.onError.emit(err);
        });
      }
    } else {
      console.log(`[DeviceDiscoveryModel] No change in discovery state needed (already ${this._forciblyDisabled ? 'disabled' : 'enabled'})`);
    }
  }

  public async init(): Promise<boolean> {
    if (this._initialized) return true;
    if (this._initializing) return false; 
    this._initializing = true;
    debug('Initializing DeviceDiscoveryModel...');
    console.log('[DeviceDiscoveryModel] Initializing...');

    try {
      // First get or initialize the QuicModel for transport
      if (!this._transport) {
        if (!this._quicModel) {
          console.log('[DeviceDiscoveryModel] Getting QuicModel instance');
          this._quicModel = QuicModel.getInstance(); 
        }
        
        // Check if QuicModel is already initialized before attempting to initialize it
        if (!this._quicModel.isInitialized()) {
          console.log('[DeviceDiscoveryModel] Initializing QuicModel');
          const quicInitialized = await this._quicModel.init();
          if (!quicInitialized) {
            console.error('[DeviceDiscoveryModel] Failed to initialize QuicModel');
            throw new Error('Failed to initialize QuicModel');
          }
          console.log('[DeviceDiscoveryModel] QuicModel initialized successfully');
        } else {
          console.log('[DeviceDiscoveryModel] QuicModel is already initialized');
        }
        
        this._transport = this._quicModel.getTransport();
        if (!this._transport) {
          this._initializing = false;
          const err = new Error('Failed to obtain QUIC transport for DeviceDiscoveryModel');
          this.onError.emit(err);
          console.error('[DeviceDiscoveryModel]', err.message);
          return false;
        }
        console.log('[DeviceDiscoveryModel] Got transport from QuicModel:', 
                   this._transport.isInitialized() ? 'initialized' : 'not initialized');
      }

      // Validate identity data
      if (!this._appOwnDeviceId || !this._appOwnHexSecretKey || !this._appOwnHexPublicKey) {
        console.warn('[DeviceDiscoveryModel] Own identity (deviceId, secretKey, publicKey) not fully set. Credential Verifier will use placeholders or fail.');
      }

      // Create discovery protocol with validated transport
      const discoveryProtocolConfig: DiscoveryConfig = {
        deviceId: this._appOwnDeviceId,
        deviceName: this._config.ownDeviceName!,
        deviceType: this._config.ownDeviceType!,
        capabilities: this._config.ownCapabilities!,
        version: this._config.ownVersion!,
        discoveryPort: this._config.discoveryPort!,
        discoveryInterval: this._config.discoveryInterval!,
        maxAge: this._config.maxAge!,
        broadcastAddress: this._config.broadcastAddress!,
      };
      console.log('[DeviceDiscoveryModel] Creating DiscoveryProtocol with config:', JSON.stringify(discoveryProtocolConfig));
      this._discoveryProtocol = new DiscoveryProtocol(discoveryProtocolConfig, this._transport);
    
      // CredentialVerifier will be created in setOwnIdentity() when real keys are provided

      // Initialize DiscoveryProtocol with proper error handling
      console.log('[DeviceDiscoveryModel] Initializing DiscoveryProtocol');
      let discoveryProtocolInitialized = false;
      try {
        console.log('[DeviceDiscoveryModel] Configuration for DiscoveryProtocol:',
                    JSON.stringify({
                      deviceId: this._appOwnDeviceId,
                      deviceName: this._config.ownDeviceName,
                      deviceType: this._config.ownDeviceType,
                      capabilities: this._config.ownCapabilities,
                      version: this._config.ownVersion,
                      port: this._config.discoveryPort,
                      broadcastAddress: this._config.broadcastAddress,
                      isTransportInitialized: this._transport ? this._transport.isInitialized() : false
                    }));
                    
        if (!this._discoveryProtocol) {
          console.error('[DeviceDiscoveryModel] DiscoveryProtocol is null or undefined');
          throw new Error('DiscoveryProtocol is null or undefined');
        }
        
        // Check transport before initialization
        if (!this._transport) {
          console.error('[DeviceDiscoveryModel] Transport is null or undefined');
          throw new Error('Transport is null or undefined');
        }
        
        console.log('[DeviceDiscoveryModel] Calling DiscoveryProtocol.init()');
        discoveryProtocolInitialized = await this._discoveryProtocol.init();
        console.log('[DeviceDiscoveryModel] DiscoveryProtocol.init() returned:', discoveryProtocolInitialized);
        
        if (!discoveryProtocolInitialized) {
          throw new Error('DiscoveryProtocol initialization returned false');
        }
        console.log('[DeviceDiscoveryModel] DiscoveryProtocol initialized successfully');
      } catch (discoveryError) {
        console.error('[DeviceDiscoveryModel] Failed to initialize DiscoveryProtocol:', discoveryError);
        throw discoveryError;
      }

      // Set up event listeners for DiscoveryProtocol
      this._discoveryProtocol.onDeviceDiscovered.listen(this.handleDeviceDiscovered.bind(this));
      this._discoveryProtocol.onDeviceUpdated.listen(this.handleDeviceUpdated.bind(this));
      this._discoveryProtocol.onDeviceLost.listen(this.handleDeviceLost.bind(this));
      this._discoveryProtocol.onError.listen((err) => this.onError.emit(err));
      
      // CredentialVerifier event listeners will be set up in setOwnIdentity() when it's created

      this._initialized = true;
      this._initializing = false;
      debug('DeviceDiscoveryModel initialized successfully.');
      console.log('[DeviceDiscoveryModel] Initialization complete. Discovery forcibly disabled:', this._forciblyDisabled);
      
      // DO NOT auto-start discovery here - let the settings service control when discovery starts
      // The settings service will call startDiscovery() if discovery is enabled in settings
      
      return true;
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Initialization error:', error);
      this._initialized = false;
      this._initializing = false;
      if (error instanceof Error) {
        this.onError.emit(error);
      } else {
        this.onError.emit(new Error(`Unknown error during initialization: ${String(error)}`));
      }
      return false;
    }
  }

  private handleDeviceDiscovered(device: Device): void {
    console.log(`[DeviceDiscoveryModel] Device discovered: ${device.id} (${device.name}, ${device.type})`);
    debug(`Device discovered: ${device.id}, ${device.name}`);
    
    // Check if device is a valid credential already
    if (this._credentialVerifier) {
      const hasCredential = this._credentialVerifier.hasValidCredential(device.id);
      device.hasValidCredential = hasCredential;
      
      if (!hasCredential) {
        // Start credential verification process if needed
        this._credentialVerifier.startVerification(device.id).catch(err => {
          console.error(`[DeviceDiscoveryModel] Error starting credential verification for ${device.id}:`, err);
        });
      }
    }
    
    this.onDeviceDiscovered.emit(device);
  }

  private handleDeviceUpdated(device: Device): void {
    debug(`Device updated: ${device.id}, ${device.name}`);
    console.log(`[DeviceDiscoveryModel] Device updated: ${device.id} (${device.name}, ${device.type})`);
    this.onDeviceUpdated.emit(device);
  }

  private handleDeviceLost(deviceId: string): void {
    debug(`Device lost: ${deviceId}`);
    console.log(`[DeviceDiscoveryModel] Device lost: ${deviceId}`);
    this.onDeviceLost.emit(deviceId);
  }

  private handleCredentialVerified(deviceId: string, credentialToken: Credential): void { 
    debug(`Credential verified for device: ${deviceId}`);
    console.log(`[DeviceDiscoveryModel] Credential verified for device: ${deviceId}`);
    // Update the device record with credential status
    const device = this._discoveryProtocol?.getDevice(deviceId);
    if (device) {
      device.hasValidCredential = true;
      this.onDeviceUpdated.emit(device);
    }
  }

  private handleCredentialRejected(deviceId: string, reason: string): void {
    debug(`Credential rejected for device: ${deviceId}, reason: ${reason}`);
    console.log(`[DeviceDiscoveryModel] Credential rejected for device: ${deviceId}, reason: ${reason}`);
    // Update the device record with credential status
    const device = this._discoveryProtocol?.getDevice(deviceId);
    if (device) {
      device.hasValidCredential = false;
      this.onDeviceUpdated.emit(device);
    }
  }

  public async startDiscovery(): Promise<void> {
    if (this._isDiscovering) {
      debug('Discovery already running');
      console.log('[DeviceDiscoveryModel] Discovery already running - ignoring startDiscovery() call');
      return;
    }
    
    if (this._forciblyDisabled) {
      debug('Discovery is forcibly disabled, cannot start');
      console.log('[DeviceDiscoveryModel] Discovery is forcibly disabled, cannot start');
      return;
    }
    
    if (!this._initialized) {
      debug('DeviceDiscoveryModel not initialized, initializing now');
      console.log('[DeviceDiscoveryModel] Not initialized, initializing now before starting discovery');
      const initialized = await this.init();
      if (!initialized) {
        throw new Error('Failed to initialize DeviceDiscoveryModel');
      }
    }
    
    try {
      console.log('[DeviceDiscoveryModel] Starting discovery protocol...');
      await this._discoveryProtocol!.startDiscovery();
      this._isDiscovering = true;
      console.log('[DeviceDiscoveryModel] Discovery started successfully');
      this.onDiscoveryStarted.emit();
      debug('Discovery started');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error starting discovery:', error);
      debug('Error starting discovery: %o', error);
      this._isDiscovering = false;
      throw error;
    }
  }

  public async stopDiscovery(calledFromSettingsChange: boolean = false): Promise<void> {
    if (!this._isDiscovering) {
      debug('Discovery not running');
      console.log('[DeviceDiscoveryModel] Discovery not running - ignoring stopDiscovery() call');
      return;
    }
    
    if (!this._initialized || !this._discoveryProtocol) {
      debug('DeviceDiscoveryModel not initialized, cannot stop discovery');
      console.log('[DeviceDiscoveryModel] Not initialized, cannot stop discovery');
      this._isDiscovering = false;
      return;
    }
    
    try {
      console.log('[DeviceDiscoveryModel] Stopping discovery protocol...');
      await this._discoveryProtocol.stopDiscovery();
      this._isDiscovering = false;
      console.log('[DeviceDiscoveryModel] Discovery stopped successfully');
      this.onDiscoveryStopped.emit();
      debug('Discovery stopped');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error stopping discovery:', error);
      debug('Error stopping discovery: %o', error);
      // Force flag to false even on error to avoid stuck state
      this._isDiscovering = false;
      throw error;
    }
  }

  /**
   * Force stop discovery - more aggressive stop that ensures discovery is disabled
   * This method sets forciblyDisabled first, then stops discovery
   */
  public async forceStopDiscovery(): Promise<void> {
    console.log('[DeviceDiscoveryModel] Force stopping discovery...');
    
    // First, set forcibly disabled to prevent restart
    this._forciblyDisabled = true;
    console.log('[DeviceDiscoveryModel] Set forciblyDisabled=true');
    
    // Then stop discovery if it's running
    if (this._isDiscovering) {
      try {
        await this.stopDiscovery();
        console.log('[DeviceDiscoveryModel] Force stop completed successfully');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error during force stop:', error);
        // Force the flags to false even on error
        this._isDiscovering = false;
        throw error;
      }
    } else {
      console.log('[DeviceDiscoveryModel] Discovery was not running, force stop completed');
    }
  }

  public getDevices(): Device[] {
    return this._discoveryProtocol?.getDevices() || [];
  }

  public getDevice(deviceId: string): Device | undefined {
    return this._discoveryProtocol?.getDevice(deviceId);
  }

  public isDiscovering(): boolean {
    return this._isDiscovering;
  }

  public setForciblyDisabled(disabled: boolean): void {
    console.log(`[DeviceDiscoveryModel] Setting forcibly disabled: ${disabled}`);
    this._forciblyDisabled = disabled;
  }

  public async shutdown(): Promise<void> {
    debug('Shutting down DeviceDiscoveryModel');
    console.log('[DeviceDiscoveryModel] Shutting down...');
    
    // Stop discovery if running
    if (this._isDiscovering) {
      try {
        console.log('[DeviceDiscoveryModel] Stopping discovery during shutdown...');
        await this.stopDiscovery();
      } catch (error) {
        debug('Error stopping discovery during shutdown: %o', error);
        console.error('[DeviceDiscoveryModel] Error stopping discovery during shutdown:', error);
      }
    }
    
    // Shut down credential verifier
    if (this._credentialVerifier) {
      try {
        console.log('[DeviceDiscoveryModel] Shutting down CredentialVerifier...');
        await this._credentialVerifier.shutdown();
      } catch (error) {
        debug('Error shutting down credential verifier: %o', error);
        console.error('[DeviceDiscoveryModel] Error shutting down credential verifier:', error);
      }
    }
    
    // Shut down discovery protocol
    if (this._discoveryProtocol) {
      try {
        console.log('[DeviceDiscoveryModel] Shutting down DiscoveryProtocol...');
        await this._discoveryProtocol.shutdown();
      } catch (error) {
        debug('Error shutting down discovery protocol: %o', error);
        console.error('[DeviceDiscoveryModel] Error shutting down discovery protocol:', error);
      }
    }
    
    this._initialized = false;
    this._isDiscovering = false;
    console.log('[DeviceDiscoveryModel] Shutdown complete');
    debug('DeviceDiscoveryModel shutdown complete');
  }
  
  /**
   * Diagnostic method to check discovery state
   */
  public getDiagnosticInfo(): string {
    const info = {
      initialized: this._initialized,
      initializing: this._initializing,
      isDiscovering: this._isDiscovering,
      forciblyDisabled: this._forciblyDisabled,
      transportAvailable: !!this._transport,
      transportInitialized: this._transport?.isInitialized() || false,
      discoveryProtocolAvailable: !!this._discoveryProtocol,
      discoveryConfig: this._config,
      devices: this.getDevices().map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        hasCredential: d.hasValidCredential || false
      }))
    };
    
    return JSON.stringify(info, null, 2);
  }

  /**
   * Register device ownership information
   * This method is called after a verifiable credential has been successfully sent to a device
   * 
   * @param deviceId The ID of the device
   * @param ownerPersonId The Person ID of the owner
   */
  public async registerDeviceOwner(deviceId: string, ownerPersonId: string): Promise<void> {
    debug(`Registering device owner: ${deviceId} -> ${ownerPersonId}`);
    console.log(`[DeviceDiscoveryModel] Registering device owner: ${deviceId} -> ${ownerPersonId}`);
    
    // Find the device and update its owner information
    const device = this.getDevice(deviceId);
    if (device) {
      device.owner = ownerPersonId;
      device.hasValidCredential = true;
      console.log(`[DeviceDiscoveryModel] Updated device ${deviceId} with owner ${ownerPersonId}`);
      this.onDeviceUpdated.emit(device);
    } else {
      console.warn(`[DeviceDiscoveryModel] Device ${deviceId} not found, cannot register owner`);
    }
  }
}