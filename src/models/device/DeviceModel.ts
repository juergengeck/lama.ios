/**
 * DeviceModel - Manages device instances in ONE architecture
 * 
 * Handles device registration, ownership, and credential management
 * by leveraging ONE object storage for persistence.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { DeviceDiscoveryModel } from '../network/DeviceDiscoveryModel';
import { QuicModel } from '../network/QuicModel';
import Debug from 'debug';
import { createCryptoHash } from '@refinio/one.core/lib/system/crypto-helpers.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { getObjectByIdHash, storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
// Import device types from recipes
import { Device, DeviceSettings, DeviceCredential, DeviceRegistrationResult } from '../../recipes/device';

// Initialize debug logger
const debugLogger = Debug('one:device:model');

/**
 * Discovered device from the network discovery system
 */
interface DiscoveredDevice {
  id: string;
  name: string;
  type: string;
  address: string;
  port: number;
  capabilities: any;
  connected: boolean;
  hasValidCredential: boolean;
  lastSeen: number;
  ownerId?: SHA256IdHash<Person>;
  macAddress?: string;
  serialNumber?: string;
  firmwareVersion?: string;
}

/**
 * Model for managing device instances and credentials
 * following ONE architecture patterns.
 */
export class DeviceModel extends Model {
  // Cache of devices (keyed by deviceId)
  private _devices = new Map<string, Device>();
  
  // Cache of device settings (keyed by deviceId)
  private _deviceSettings = new Map<string, DeviceSettings>();
  
  // Cache of credentials (keyed by id)
  private _credentials = new Map<string, DeviceCredential>();
  
  // Required models
  private _leuteModel: LeuteModel | null = null;
  private _deviceDiscoveryModel: DeviceDiscoveryModel | null = null;
  
  // Initialization state
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  
  // Anonymous device owner ID hash (for devices not yet owned)
  private _anonymousOwnerIdHash: SHA256IdHash<Person> | null = null;
  
  // Events
  public readonly onDeviceRegistered = new OEvent<(device: Device) => void>();
  public readonly onDeviceCredentialIssued = new OEvent<(credential: DeviceCredential, device: Device) => void>();
  public readonly onDeviceOwnershipChanged = new OEvent<(device: Device, ownerId: SHA256IdHash<Person>) => void>();
  public readonly onDeviceSettingsChanged = new OEvent<(deviceId: string, settings: DeviceSettings) => void>();
  
  // Singleton instance
  private static _instance: DeviceModel | null = null;
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): DeviceModel {
    if (!DeviceModel._instance) {
      DeviceModel._instance = new DeviceModel();
    }
    return DeviceModel._instance;
  }
  
  /**
   * Ensure model is initialized
   */
  public static async ensureInitialized(leuteModel: LeuteModel): Promise<DeviceModel> {
    const instance = DeviceModel.getInstance();
    if (!instance.isInitialized()) {
      await instance.init(leuteModel);
    }
    return instance;
  }
  
  /**
   * Constructor
   */
  constructor() {
    super();
    debugLogger('DeviceModel created');
  }
  
  /**
   * Initialize the device model
   */
  public async init(leuteModel: LeuteModel): Promise<void> {
    // Check if already initialized
    if (this._initialized) {
      debugLogger('Already initialized');
      return;
    }
    
    // Check if already initializing
    if (this._initializing) {
      debugLogger('Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    debugLogger('Initializing device model');
    
    try {
      // Store the leute model
      this._leuteModel = leuteModel;
      
      // Generate anonymous owner ID hash
      this._anonymousOwnerIdHash = await this._getAnonymousOwnerIdHash();
      
      // Get the device discovery model
      try {
        this._deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();
        
        // Set up event listeners for device discovery
        this._deviceDiscoveryModel.onDeviceDiscovered.listen(this._handleDeviceDiscovered.bind(this));
        this._deviceDiscoveryModel.onDeviceUpdated.listen(this._handleDeviceUpdated.bind(this));
        this._deviceDiscoveryModel.onDeviceLost.listen(this._handleDeviceLost.bind(this));
      } catch (e) {
        debugLogger('DeviceDiscoveryModel not available: %o', e);
        // Continue initialization even without the device discovery model
      }
      
      // Load stored devices
      await this._loadStoredDevices();
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      
      debugLogger('Device model initialized successfully');
    } catch (error) {
      this._initializing = false;
      debugLogger('Initialization failed: %o', error);
      throw error;
    }
  }
  
  /**
   * Get anonymous owner ID hash for unowned devices
   * Uses a dummy email "unknown@device.local" to create a consistent person ID
   */
  private async _getAnonymousOwnerIdHash(): Promise<SHA256IdHash<Person>> {
    // Create a dummy person ID hash for devices not yet owned
    const dummyPersonObject = { 
      $type$: 'Person', 
      email: 'unknown@device.local' 
    } as const;
    
    const personIdHash = await calculateIdHashOfObj(dummyPersonObject) as SHA256IdHash<Person>;
    return personIdHash;
  }
  
  /**
   * Check if the model is initialized
   */
  public isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Get a device by its deviceId
   */
  public async getDevice(deviceId: string): Promise<Device | null> {
    // Check cache first
    if (this._devices.has(deviceId)) {
      return this._devices.get(deviceId) || null;
    }
    
    // Try to load from storage via discovered devices
    try {
      // For already registered devices, search the cache for matching deviceId property
      const cachedDevices = Array.from(this._devices.values());
      const foundDevice = cachedDevices.find(device => device.deviceId === deviceId);
      if (foundDevice) {
        return foundDevice;
      }
      
      // If discovery model is available, try to find device there
      if (this._deviceDiscoveryModel) {
        const discoveredDevice = this._deviceDiscoveryModel.getDevice(deviceId) as unknown as DiscoveredDevice;
        if (discoveredDevice) {
          // Get device name - use provided name or generate one from ID
          const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;
          
          // Get the owner - if unowned, use anonymous owner ID
          // If it has an ownerId already, use that 
          const owner = discoveredDevice.ownerId || this._anonymousOwnerIdHash;
          
          if (!owner) {
            debugLogger('Cannot create device without owner ID');
            return null;
          }
          
          // Convert to our Device interface
          const device: Device = {
            $type$: 'Device',
            owner, 
            name: deviceName,
            deviceId: discoveredDevice.id,
            deviceType: discoveredDevice.type,
            address: discoveredDevice.address,
            port: discoveredDevice.port,
            capabilities: this._parseCapabilities(discoveredDevice.capabilities),
            hasValidCredential: discoveredDevice.hasValidCredential,
            firstSeen: Date.now(),
            lastSeen: discoveredDevice.lastSeen
          };
          
          // Add optional properties if they exist
          if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
          if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
          if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
          
          // Store in cache and persistent storage
          this._devices.set(deviceId, device);
          await this._storeDevice(device);
          
          // Create default settings if not exist
          await this._ensureDeviceSettings(deviceId, device.name, !!discoveredDevice.connected);
          
          return device;
        }
      }
    } catch (error) {
      debugLogger('Error loading device from storage: %o', error);
    }
    
    return null;
  }
  
  /**
   * Get device settings by device ID
   */
  public async getDeviceSettings(deviceId: string): Promise<DeviceSettings | null> {
    // Check cache first
    if (this._deviceSettings.has(deviceId)) {
      return this._deviceSettings.get(deviceId) || null;
    }
    
    try {
      // Get device
      const device = await this.getDevice(deviceId);
      if (!device) {
        return null;
      }
      
      // Calculate the device's idHash with proper typing
      const deviceIdObject = { 
        $type$: 'Device', 
        owner: device.owner,
        name: device.name 
      } as const;
      
      const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;
      
      // Calculate the settings idHash using the device's idHash as forDevice
      const settingsIdObject = { $type$: 'DeviceSettings', forDevice: deviceIdHash } as const;
      const settingsIdHash = await calculateIdHashOfObj(settingsIdObject);
      
      // Try to load settings from storage
      const result = await getObjectByIdHash(settingsIdHash);
      
      if (result && result.obj) {
        const settingsObj = result.obj as unknown;
        if (typeof settingsObj === 'object' && settingsObj !== null && '$type$' in settingsObj && settingsObj.$type$ === 'DeviceSettings') {
          const settings = settingsObj as DeviceSettings;
          // Update cache
          this._deviceSettings.set(deviceId, settings);
          return settings;
        }
      }
    } catch (error) {
      debugLogger('Error loading device settings from storage: %o', error);
    }
    
    return null;
  }
  
  /**
   * Update device settings
   */
  public async updateDeviceSettings(
    deviceId: string, 
    updatedSettings: Partial<Omit<DeviceSettings, '$type$' | 'forDevice' | 'deviceId' | 'lastModified' | 'modifiedBy'>>
  ): Promise<DeviceSettings | null> {
    // Get existing settings or create defaults
    const settings = await this.getDeviceSettings(deviceId) || 
      await this._createDefaultDeviceSettings(deviceId);
    
    if (!settings) {
      return null;
    }
    
    // Get current user's person ID for tracking who made the change
    let personId: SHA256IdHash<Person> | undefined;
    if (this._leuteModel) {
      try {
        const me = await this._leuteModel.me();
        const profile = await me.mainProfile();
        personId = profile.personId;
      } catch (e) {
        debugLogger('Could not get current user ID: %o', e);
        // Continue without user ID
      }
    }
    
    // Update settings with new values
    const newSettings: DeviceSettings = {
      ...settings,
      ...updatedSettings,
      $type$: 'DeviceSettings', // Ensure type is maintained
      forDevice: settings.forDevice, // Keep original forDevice (it's an isID field)
      deviceId: settings.deviceId, // Keep original deviceId
      lastModified: Date.now(),
      modifiedBy: personId
    };
    
    // Store in versioned storage
    await storeVersionedObject(newSettings);
    
    // Update cache
    this._deviceSettings.set(deviceId, newSettings);
    
    // Emit event
    this.onDeviceSettingsChanged.emit(deviceId, newSettings);
    
    return newSettings;
  }
  
  /**
   * Update device connection state
   */
  public async updateDeviceConnectionState(
    deviceId: string, 
    isConnected: boolean
  ): Promise<DeviceSettings | null> {
    return this.updateDeviceSettings(deviceId, { isConnected });
  }
  
  /**
   * Get all known devices
   */
  public async getDevices(): Promise<Device[]> {
    const devices: Device[] = [];
    
    // Get devices from discovery model if available
    if (this._deviceDiscoveryModel) {
      const discoveredDevices = this._deviceDiscoveryModel.getDevices() as unknown as DiscoveredDevice[];
      
      // Process each discovered device
      for (const discoveredDevice of discoveredDevices) {
        // Check if we already have this device in cache
        let device = this._devices.get(discoveredDevice.id);
        
        if (!device) {
          const deviceId = discoveredDevice.id;
          // Get device name - use provided name or generate one from ID
          const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;
          
          // Get the owner - if unowned, use anonymous owner ID
          const owner = discoveredDevice.ownerId || this._anonymousOwnerIdHash;
          
          if (!owner) {
            debugLogger('Cannot create device without owner ID');
            continue;
          }
          
          // Create a new Device object
          device = {
            $type$: 'Device',
            owner,
            name: deviceName,
            deviceId: discoveredDevice.id,
            deviceType: discoveredDevice.type,
            address: discoveredDevice.address,
            port: discoveredDevice.port,
            capabilities: this._parseCapabilities(discoveredDevice.capabilities),
            hasValidCredential: discoveredDevice.hasValidCredential,
            firstSeen: Date.now(),
            lastSeen: discoveredDevice.lastSeen
          };
          
          // Add optional properties if they exist
          if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
          if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
          if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
          
          // Store in cache and persistent storage
          this._devices.set(discoveredDevice.id, device);
          await this._storeDevice(device);
          
          // Ensure default settings exist
          await this._ensureDeviceSettings(discoveredDevice.id, device.name, !!discoveredDevice.connected);
        } else {
          // Update existing device with latest discovery information
          device.address = discoveredDevice.address;
          device.port = discoveredDevice.port;
          device.lastSeen = discoveredDevice.lastSeen;
          device.hasValidCredential = discoveredDevice.hasValidCredential;
          device.capabilities = this._parseCapabilities(discoveredDevice.capabilities);
          
          // Update optional properties if they exist
          if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
          if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
          if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
          
          // Update in storage
          await this._storeDevice(device);
          
          // Update connection state in settings
          await this.updateDeviceConnectionState(discoveredDevice.id, !!discoveredDevice.connected);
        }
        
        devices.push(device);
      }
    }
    
    // Add any cached devices not already included
    for (const [deviceId, device] of this._devices.entries()) {
      if (!devices.some(d => d.deviceId === deviceId)) {
        // Ensure capabilities is always an array before returning
        if (!Array.isArray(device.capabilities)) {
          device.capabilities = this._parseCapabilities(device.capabilities);
        }
        devices.push(device);
      }
    }
    
    return devices;
  }
  
  /**
   * Register ownership of a device for the current user
   */
  public async registerDeviceOwnership(deviceId: string): Promise<DeviceRegistrationResult> {
    if (!this._initialized) {
      return {
        success: false,
        error: 'DeviceModel not initialized'
      };
    }
    
    try {
      // Get the device
      const device = await this.getDevice(deviceId);
      if (!device) {
        return {
          success: false,
          deviceId,
          error: 'Device not found'
        };
      }
      
      // Check if device is already owned by a real user (not anonymous)
      if (device.owner !== this._anonymousOwnerIdHash) {
        // This device is already owned by someone
        if (this._leuteModel) {
          const me = await this._leuteModel.me();
          const profile = await me.mainProfile();
          const currentPersonId = profile.personId;
          
          // Device is already owned by current user
          if (currentPersonId && device.owner === currentPersonId) {
            return {
              success: true,
              deviceId
            };
          }
        }
        
        return {
          success: false,
          deviceId,
          error: 'Device is already owned by another user'
        };
      }
      
      // Get current user's person ID
      if (!this._leuteModel) {
        return {
          success: false,
          deviceId,
          error: 'LeuteModel not available'
        };
      }
      
      const me = await this._leuteModel.me();
      const profile = await me.mainProfile();
      const personId = profile.personId;
      
      if (!personId) {
        return {
          success: false,
          deviceId,
          error: 'Could not determine current user ID'
        };
      }
      
      // Create a new device with the current user as owner
      const newDeviceName = device.name; // Keep the same name
      const newDevice: Device = {
        ...device,
        owner: personId  // Change owner to current user
      };
      
      // Create and store credential
      const credential = await this._createDeviceCredential(
        personId,
        deviceId,
        device.deviceType
      );
      
      // Send credential to device
      const success = await this._sendCredentialToDevice(
        credential,
        device.address,
        device.port
      );
      
      if (!success) {
        return {
          success: false,
          deviceId,
          error: 'Failed to send credential to device'
        };
      }
      
      // Update device with credential information
      newDevice.hasValidCredential = true;
      newDevice.credentialId = credential.id;
      
      // Replace original device with new one
      this._devices.set(deviceId, newDevice);
      
      // Store updated device (with new owner)
      await this._storeDevice(newDevice);
      
      // Calculate new ID hash for device settings
      const newDeviceIdObject = { 
        $type$: 'Device', 
        owner: newDevice.owner,
        name: newDevice.name 
      } as const;
      const newDeviceIdHash = await calculateIdHashOfObj(newDeviceIdObject) as SHA256IdHash<Device>;
      
      // Update device settings to reflect ownership
      // First remove old settings and create new ones with new forDevice
      this._deviceSettings.delete(deviceId);
      
      // Create new settings
      const newSettings: DeviceSettings = {
        $type$: 'DeviceSettings',
        forDevice: newDeviceIdHash,
        deviceId, // Keep original ID for convenience
        displayName: newDevice.name,
        isConnected: false, // Initially disconnected
        autoConnect: true,
        notifications: true,
        autoUpdate: true,
        permissions: ['owner', 'control', 'configure', 'monitor'],
        lastModified: Date.now(),
        modifiedBy: personId
      };
      
      // Store in versioned storage
      await storeVersionedObject(newSettings);
      
      // Update cache
      this._deviceSettings.set(deviceId, newSettings);
      
      // Register with device discovery model
      if (this._deviceDiscoveryModel) {
        await this._deviceDiscoveryModel.registerDeviceOwner(deviceId, personId);
      }
      
      // Emit events
      this.onDeviceOwnershipChanged.emit(newDevice, personId);
      this.onDeviceSettingsChanged.emit(deviceId, newSettings);
      
      return {
        success: true,
        deviceId,
        credential
      };
    } catch (error) {
      debugLogger('Error registering device ownership: %o', error);
      return {
        success: false,
        deviceId,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }
  
  /**
   * Create a device credential
   */
  private async _createDeviceCredential(
    ownerId: SHA256IdHash<Person>,
    deviceId: string,
    deviceType: string
  ): Promise<DeviceCredential> {
    // Generate a unique ID
    const id = `credential-${deviceId}-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    
    // Create the credential object
    const credential: DeviceCredential = {
      $type$: 'DeviceCredential',
      id,
      issuer: 'lama-app',
      issuedAt: Date.now(),
      expiresAt: 0, // No expiration
      deviceId,
      deviceType,
      ownerId,
      type: 'ownership',
      permissions: 'control,configure,monitor',
      proof: await this._generateProof(id, ownerId, deviceId),
      revoked: false
    };
    
    // Store in unversioned object storage
    await storeUnversionedObject(credential);
    
    // Update cache
    this._credentials.set(id, credential);
    
    // Emit event
    const device = await this.getDevice(deviceId);
    if (device) {
      this.onDeviceCredentialIssued.emit(credential, device);
    }
    
    return credential;
  }
  
  /**
   * Generate cryptographic proof for a credential
   */
  private async _generateProof(
    id: string,
    ownerId: SHA256IdHash<Person>,
    deviceId: string
  ): Promise<string> {
    // Use createCryptoHash from ONE
    const hashInput = `${id}:${ownerId}:${deviceId}:${Date.now()}`;
    const hash = await createCryptoHash(hashInput);
    return hash.toString();
  }
  
  /**
   * Send a credential to a device
   */
  private async _sendCredentialToDevice(
    credential: DeviceCredential,
    deviceAddress: string,
    devicePort: number
  ): Promise<boolean> {
    try {
      // Ensure QUIC model is initialized
      const quicModel = QuicModel.getInstance();
      if (!quicModel.isInitialized()) {
        await quicModel.init();
      }
      
      // Create a UDP socket
      const socket = await quicModel.createUdpSocket({
        type: 'udp4',
        reuseAddr: true
      });
      
      // Convert credential to the format expected by the device
      const deviceCredential = {
        id: credential.id,
        iss: credential.issuer,
        sub: credential.ownerId,
        dev: credential.deviceId,
        typ: credential.deviceType,
        iat: Math.floor(credential.issuedAt / 1000),
        exp: Math.floor(credential.expiresAt / 1000),
        own: credential.type,
        prm: credential.permissions,
        prf: credential.proof,
        is_valid: !credential.revoked
      };
      
      // Create the credential flash packet
      const packet = {
        type: 'credential_flash',
        credential: Buffer.from(JSON.stringify(deviceCredential)).toString('base64'),
        source: 'lama-app',
        timestamp: Date.now()
      };
      
      // Send the packet to the device
      await socket.send(JSON.stringify(packet), devicePort, deviceAddress);
      
      // Wait for acknowledgment (timeout after 5 seconds)
      const timeoutPromise = new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), 5000);
      });
      
      const ackPromise = new Promise<boolean>((resolve) => {
        const handleMessage = (data: Buffer, rinfo: any) => {
          if (rinfo.address === deviceAddress && rinfo.port === devicePort) {
            try {
              const response = JSON.parse(data.toString());
              if (response.type === 'credential_ack' && response.success) {
                socket.removeListener('message', handleMessage);
                resolve(true);
              }
            } catch (e) {
              // Ignore parsing errors
            }
          }
        };
        
        socket.on('message', handleMessage);
        
        // Clean up handler after timeout
        setTimeout(() => {
          socket.removeListener('message', handleMessage);
        }, 5000);
      });
      
      // Wait for acknowledgment or timeout
      const success = await Promise.race([ackPromise, timeoutPromise]);
      
      // Close the socket
      await socket.close();
      
      return success;
    } catch (error) {
      debugLogger('Error sending credential to device: %o', error);
      return false;
    }
  }
  
  /**
   * Store a device in the ONE object store
   */
  private async _storeDevice(device: Device): Promise<void> {
    try {
      // Ensure capabilities is always an array
      if (!Array.isArray(device.capabilities)) {
        device.capabilities = this._parseCapabilities(device.capabilities);
      }
      
      await storeVersionedObject(device);
    } catch (error) {
      debugLogger('Error storing device: %o', error);
    }
  }
  
  /**
   * Parse capabilities from various formats into a string array
   */
  private _parseCapabilities(capabilities: any): string[] {
    if (!capabilities) return [];
    
    if (Array.isArray(capabilities)) {
      return capabilities.map(cap => String(cap));
    }
    
    if (typeof capabilities === 'string') {
      if (capabilities.trim() === '') return [];
      return capabilities.split(',').map(cap => cap.trim()).filter(Boolean);
    }
    
    if (typeof capabilities === 'object' && capabilities !== null) {
      return Object.entries(capabilities)
        .filter(([_, value]) => !!value)
        .map(([key]) => key);
    }
    
    // Default fallback for unexpected types
    debugLogger('Unexpected capabilities format: %o', capabilities);
    return [];
  }
  
  /**
   * Create default device settings
   */
  private async _createDefaultDeviceSettings(
    deviceId: string, 
    deviceName?: string,
    isConnected: boolean = false
  ): Promise<DeviceSettings | null> {
    try {
      // Get the device
      const device = await this.getDevice(deviceId);
      if (!device) {
        debugLogger('Cannot create settings for non-existent device: %s', deviceId);
        return null;
      }
      
      // Calculate the device's idHash with proper typing
      const deviceIdObject = { 
        $type$: 'Device', 
        owner: device.owner,
        name: device.name 
      } as const;
      
      const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;
      
      // Create default settings
      const settings: DeviceSettings = {
        $type$: 'DeviceSettings',
        forDevice: deviceIdHash,
        deviceId, // Keep original ID for convenience
        displayName: deviceName || device.name,
        isConnected,
        autoConnect: false,
        notifications: true,
        autoUpdate: true,
        permissions: ['view'],
        lastModified: Date.now()
      };
      
      // Store in versioned storage
      await storeVersionedObject(settings);
      
      // Update cache
      this._deviceSettings.set(deviceId, settings);
      
      return settings;
    } catch (error) {
      debugLogger('Error creating default device settings: %o', error);
      return null;
    }
  }
  
  /**
   * Ensure device settings exist
   */
  private async _ensureDeviceSettings(
    deviceId: string, 
    deviceName?: string,
    isConnected: boolean = false
  ): Promise<DeviceSettings | null> {
    // Check if settings already exist
    const existingSettings = await this.getDeviceSettings(deviceId);
    if (existingSettings) {
      // Update connection state if needed
      if (existingSettings.isConnected !== isConnected) {
        return this.updateDeviceSettings(deviceId, { isConnected });
      }
      return existingSettings;
    }
    
    // Create default settings
    return this._createDefaultDeviceSettings(deviceId, deviceName, isConnected);
  }
  
  /**
   * Load stored devices from the ONE object store
   */
  private async _loadStoredDevices(): Promise<void> {
    // For now, we'll rely on discovery to populate devices
    // This would require enumerating object storage, which may not be directly supported
  }
  
  /**
   * Handle device discovered event from DeviceDiscoveryModel
   */
  private async _handleDeviceDiscovered(discoveredDevice: any): Promise<void> {
    try {
      // Get existing device or create new one
      const deviceId = discoveredDevice.id;
      let device = this._devices.get(deviceId);
      
      if (!device) {
        // Get device name - use provided name or generate one from ID
        const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;
        
        // Get the owner - if unowned, use anonymous owner ID
        const owner = discoveredDevice.ownerId || this._anonymousOwnerIdHash;
        
        if (!owner) {
          debugLogger('Cannot create device without owner ID');
          return;
        }
        
        // Create a new Device object
        device = {
          $type$: 'Device',
          owner,
          name: deviceName,
          deviceId: discoveredDevice.id,
          deviceType: discoveredDevice.type,
          address: discoveredDevice.address,
          port: discoveredDevice.port,
          capabilities: this._parseCapabilities(discoveredDevice.capabilities),
          hasValidCredential: discoveredDevice.hasValidCredential,
          firstSeen: Date.now(),
          lastSeen: discoveredDevice.lastSeen
        };
        
        // Add optional properties if they exist
        if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
        if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
        if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
        
        // Store in cache and persistent storage
        this._devices.set(deviceId, device);
        await this._storeDevice(device);
        
        // Ensure default settings exist with connection state
        await this._ensureDeviceSettings(
          deviceId, 
          device.name, 
          !!discoveredDevice.connected
        );
        
        // Emit event for newly discovered device
        this.onDeviceRegistered.emit(device);
      }
    } catch (error) {
      debugLogger('Error handling device discovered: %o', error);
    }
  }
  
  /**
   * Handle device updated event from DeviceDiscoveryModel
   */
  private async _handleDeviceUpdated(discoveredDevice: any): Promise<void> {
    try {
      // Try to get from cache first
      const deviceId = discoveredDevice.id;
      let device = this._devices.get(deviceId);
      
      if (device) {
        // Update existing device with latest discovery information
        device.address = discoveredDevice.address;
        device.port = discoveredDevice.port;
        device.lastSeen = discoveredDevice.lastSeen;
        device.hasValidCredential = discoveredDevice.hasValidCredential;
        device.capabilities = this._parseCapabilities(discoveredDevice.capabilities);
        
        // Update optional properties if they exist
        if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
        if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
        if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
        
        // Update in storage
        await this._storeDevice(device);
        
        // Update connection state in settings
        const isConnected = typeof discoveredDevice.connected === 'boolean' ? discoveredDevice.connected : false;
        await this.updateDeviceConnectionState(deviceId, isConnected);
        
        // Update ownership if changed (note: we don't change the owner field as it's an isID field)
      } else {
        // Handle as new device
        await this._handleDeviceDiscovered(discoveredDevice);
      }
    } catch (error) {
      debugLogger('Error handling device updated: %o', error);
    }
  }
  
  /**
   * Handle device lost event from DeviceDiscoveryModel
   */
  private async _handleDeviceLost(deviceId: string): Promise<void> {
    try {
      const device = this._devices.get(deviceId);
      if (device) {
        // Update last seen timestamp
        device.lastSeen = Date.now();
        await this._storeDevice(device);
        
        // Update connection state in settings
        await this.updateDeviceConnectionState(deviceId, false);
      }
    } catch (error) {
      debugLogger('Error handling device lost: %o', error);
    }
  }

  /**
   * Shutdown the model
   */
  public async shutdown(): Promise<void> {
    debugLogger('Shutting down DeviceModel');
    this._initialized = false;
    this._initializing = false;
    this._leuteModel = null;
    this._deviceDiscoveryModel = null;
    this._devices.clear();
    this._deviceSettings.clear();
    this._credentials.clear();
  }
}

// Export the singleton instance
export default DeviceModel; 