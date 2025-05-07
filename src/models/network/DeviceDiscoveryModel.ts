/**
 * DeviceDiscoveryModel - Manages device discovery using the new DiscoveryProtocol.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import Debug from 'debug';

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
    
    this._appOwnDeviceId = this._config.ownDeviceId!;
    // WARNING: Placeholders - replace with secure key loading
    this._appOwnHexSecretKey = 'placeholder-app-secret-key-must-be-64bytes-hex-for-tweetnacl'; 
    this._appOwnHexPublicKey = 'placeholder-app-public-key-must-be-32bytes-hex-for-tweetnacl'; 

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
  }

  public setQuicModel(quicModel: QuicModel): void {
    this._quicModel = quicModel;
    this._transport = this._quicModel.getTransport();
    debug('QuicModel set, transport obtained.');
  }

  public setSettingsService(settingsService: DeviceSettingsService): void {
    settingsService.onSettingsChanged.listen(() => {
      const settings = settingsService.getSettings();
      if (settings) {
        this.handleExternalSettingsChange(settings.discoveryEnabled);
      }
    });
    const currentSettings = settingsService.getSettings();
    this._forciblyDisabled = !(currentSettings?.discoveryEnabled === true);
    debug(`Initialized with discovery settings: enabled=${!this._forciblyDisabled}`);
  }
  
  private handleExternalSettingsChange(discoveryEnabled: boolean): void {
    debug(`Handling external settings change: discoveryEnabled = ${discoveryEnabled}`);
    const previouslyDisabled = this._forciblyDisabled;
    this._forciblyDisabled = !discoveryEnabled;

    if (previouslyDisabled !== this._forciblyDisabled) {
      if (this._forciblyDisabled && this._isDiscovering) {
        this.stopDiscovery().catch(err => this.onError.emit(err));
      } else if (!this._forciblyDisabled && this._initialized && !this._isDiscovering) {
        this.startDiscovery().catch(err => this.onError.emit(err));
      }
    }
  }

  public async init(): Promise<boolean> {
    if (this._initialized) return true;
    if (this._initializing) return false; 
    this._initializing = true;
    debug('Initializing DeviceDiscoveryModel...');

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
            throw new Error('Failed to initialize QuicModel');
          }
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
      this._discoveryProtocol = new DiscoveryProtocol(discoveryProtocolConfig, this._transport);
      
      // Create credential verifier with validated transport
      const credentialVerifierConfig: CredentialVerifierConfig = {
        deviceId: this._appOwnDeviceId, 
        secretKey: this._appOwnHexSecretKey, 
        publicKey: this._appOwnHexPublicKey, 
        challengeTimeout: this._config.challengeTimeout!, 
        credentialTtl: this._config.credentialTtl!, 
      };
      this._credentialVerifier = new CredentialVerifier(credentialVerifierConfig, this._transport);

      // Initialize components with proper error handling
      console.log('[DeviceDiscoveryModel] Initializing DiscoveryProtocol');
      let discoveryProtocolInitialized = false;
      try {
        discoveryProtocolInitialized = await this._discoveryProtocol.init();
        if (!discoveryProtocolInitialized) {
          throw new Error('DiscoveryProtocol initialization returned false');
        }
      } catch (discoveryError) {
        console.error('[DeviceDiscoveryModel] Failed to initialize DiscoveryProtocol:', discoveryError);
        throw discoveryError;
      }

      console.log('[DeviceDiscoveryModel] Initializing CredentialVerifier');
      try {
        await this._credentialVerifier.init();
      } catch (credentialError) {
        console.error('[DeviceDiscoveryModel] Failed to initialize CredentialVerifier:', credentialError);
        throw credentialError;
      }

      // Set up event listeners
      this._discoveryProtocol.onDeviceDiscovered.listen(this.handleDeviceDiscovered.bind(this));
      this._discoveryProtocol.onDeviceUpdated.listen(this.handleDeviceUpdated.bind(this));
      this._discoveryProtocol.onDeviceLost.listen(this.handleDeviceLost.bind(this));
      this._discoveryProtocol.onError.listen((err) => this.onError.emit(err));
      
      this._credentialVerifier.onCredentialVerified.listen(this.handleCredentialVerified.bind(this));
      this._credentialVerifier.onCredentialRejected.listen(this.handleCredentialRejected.bind(this));
      this._credentialVerifier.onError.listen((err) => this.onError.emit(err));

      this._initialized = true;
      this._initializing = false;
      debug('DeviceDiscoveryModel initialized successfully.');
      
      if (!this._forciblyDisabled) {
        await this.startDiscovery();
      }
      return true;
    } catch (error) {
      this._initializing = false;
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[DeviceDiscoveryModel] Initialization failed:', err);
      this.onError.emit(err);
      return false;
    }
  }

  private handleDeviceDiscovered(device: Device): void {
    debug(`Device discovered by protocol: ${device.id}`);
    // Device type from interfaces.ts already includes hasValidCredential?, so no need to spread and add manually.
    // Initialize with hasValidCredential: false
    const deviceWithCredentialStatus: Device = { ...device, hasValidCredential: false };

    if (this._credentialVerifier && device.id !== this._appOwnDeviceId) {
      this._credentialVerifier.verifyCredential(device.id, device.address, device.port)
        .then(isImmediatelyVerified => {
          if (isImmediatelyVerified) {
            debug(`Credential for ${device.id} was already cached and verified.`);
          } else {
            debug(`Credential verification initiated for ${device.id}.`);
          }
        })
        .catch(err => {
            console.error(`[DeviceDiscoveryModel] Error initiating credential verification for ${device.id}:`, err);
            this.onError.emit(err);
        });
    }
    this.onDeviceDiscovered.emit(deviceWithCredentialStatus);
  }

  private handleDeviceUpdated(device: Device): void {
    debug(`Device updated by protocol: ${device.id}`);
    const hasValidCredential = this._credentialVerifier?.isDeviceVerified(device.id) || false;
    // Ensure the emitted device includes this potentially updated status
    this.onDeviceUpdated.emit({ ...device, hasValidCredential });
  }

  private handleDeviceLost(deviceId: string): void {
    debug(`Device lost by protocol: ${deviceId}`);
    this.onDeviceLost.emit(deviceId);
  }

  private handleCredentialVerified(deviceId: string, credentialToken: Credential): void { 
    debug(`Credential verified for device: ${deviceId}`);
    const device = this._discoveryProtocol?.getDevice(deviceId);
    if (device) {
      this.onDeviceUpdated.emit({ ...device, hasValidCredential: true });
    }
  }

  private handleCredentialRejected(deviceId: string, reason: string): void {
    debug(`Credential rejected for device: ${deviceId}, reason: ${reason}`);
    const device = this._discoveryProtocol?.getDevice(deviceId);
    if (device) {
      this.onDeviceUpdated.emit({ ...device, hasValidCredential: false });
    }
  }
  
  public async startDiscovery(): Promise<void> {
    if (!this._initialized) {
      debug('Cannot start discovery, model not initialized.');
      this.onError.emit(new Error('DeviceDiscoveryModel not initialized.'));
      return;
    }
    if (this._isDiscovering) {
      debug('Discovery already active.');
        return;
      }
    if (this._forciblyDisabled) {
      debug('Discovery is forcibly disabled by settings.');
      return;
    }
    if (!this._discoveryProtocol) {
      debug('DiscoveryProtocol not available.');
      this.onError.emit(new Error('DiscoveryProtocol not available.'));
            return;
        }

    debug('Starting discovery via DiscoveryProtocol...');
    try {
      await this._discoveryProtocol.startDiscovery();
      this._isDiscovering = true;
      this.onDiscoveryStarted.emit();
      debug('Device discovery started.');
        } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[DeviceDiscoveryModel] Failed to start discovery:', err);
      this.onError.emit(err);
    }
  }

  public async stopDiscovery(calledFromSettingsChange: boolean = false): Promise<void> {
    if (!this._isDiscovering) {
      debug('Discovery not active, nothing to stop.');
      return;
    }
    if (!this._discoveryProtocol) {
      debug('DiscoveryProtocol not available.');
      this.onError.emit(new Error('DiscoveryProtocol not available.'));
          return;
        }
        
    debug('Stopping discovery via DiscoveryProtocol...');
    try {
      await this._discoveryProtocol.stopDiscovery();
      this._isDiscovering = false;
      this.onDiscoveryStopped.emit();
      debug('Device discovery stopped.');
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[DeviceDiscoveryModel] Failed to stop discovery:', err);
      this.onError.emit(err);
    }
  }

  public getDevices(): Device[] {
    return this._discoveryProtocol?.getDevices() || [];
  }
  
  public getDevice(deviceId: string): Device | undefined {
    return this._discoveryProtocol?.getDevice(deviceId);
  }

  public isDiscovering(): boolean {
    return this._isDiscovering && !this._forciblyDisabled;
  }
  
  public setForciblyDisabled(disabled: boolean): void {
    debug(`Set forcibly disabled called with: ${disabled}`);
    this.handleExternalSettingsChange(!disabled);
  }

  public async shutdown(): Promise<void> {
    debug('Shutting down DeviceDiscoveryModel...');
    await this.stopDiscovery();
    if (this._discoveryProtocol) {
      await this._discoveryProtocol.shutdown();
    }
    this._initialized = false;
    this._initializing = false;
    debug('DeviceDiscoveryModel shutdown complete.');
  }
  
}