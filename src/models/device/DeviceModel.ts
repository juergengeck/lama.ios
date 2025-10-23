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
import type { DiscoveryDevice } from '../network/interfaces';
import Debug from 'debug';
import { createCryptoHash } from '@refinio/one.core/lib/system/crypto-helpers.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { getObjectByIdHash, storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
// Import device types from recipes
import { Device, DeviceSettings, DeviceRegistrationResult, DeviceList } from '../../recipes/device';
import type { VerifiableCredential } from '@OneObjectInterfaces';
import { addRecipeToRuntime, hasRecipe } from '@refinio/one.core/lib/object-recipes.js';
import { DeviceOwnershipLicense, createVerifiableCredential } from '@src/recipes/VerifiableCredential';
import type { License } from '@refinio/one.models/lib/recipes/Certificates/License.js';
import { createSignature } from '@refinio/one.core/lib/keychain.js';
import { calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Initialize debug logger
const debugLogger = Debug('one:device:model');

// Store singleton in global to survive hot reload
declare global {
  var __DeviceModel_instance: DeviceModel | undefined;
}

// RuntimeDevice consolidated into Device - all state is now persisted

/**
 * Type guard for DeviceList
 */
function isDeviceList(obj: any): obj is DeviceList {
  return obj && obj.$type$ === 'DeviceList' && Array.isArray(obj.devices);
}

/**
 * Factory to create valid Device objects with all required fields.
 * This is the ONLY way to create Device objects - no more spread operators.
 */
function createDevice(params: {
  owner: SHA256IdHash<Person>;
  name: string;
  deviceId: string;
  deviceType: string;
  address: string;
  port: number;
  capabilities: string[];
  hasValidCredential: boolean;
  isAuthenticated: boolean;
  firstSeen: number;
  lastSeen: number;
  macAddress?: string;
  serialNumber?: string;
  credentialId?: string;
  firmwareVersion?: string;
  online?: boolean;
  connected?: boolean;
  discovering?: boolean;
  blueLedStatus?: 'on' | 'off' | 'blink';
  sessionId?: string;
  discoverySource?: 'broadcast' | 'stored' | 'manual';
  status?: string;
  metadata?: string;
}): Device {
  const device: Device = {
    $type$: 'Device',
    owner: params.owner,
    name: params.name,
    deviceId: params.deviceId,
    deviceType: params.deviceType,
    address: params.address,
    port: params.port,
    capabilities: params.capabilities,
    hasValidCredential: params.hasValidCredential,
    isAuthenticated: params.isAuthenticated,
    firstSeen: params.firstSeen,
    lastSeen: params.lastSeen
  };

  // Add optional fields only if provided
  if (params.macAddress !== undefined) device.macAddress = params.macAddress;
  if (params.serialNumber !== undefined) device.serialNumber = params.serialNumber;
  if (params.credentialId !== undefined) device.credentialId = params.credentialId;
  if (params.firmwareVersion !== undefined) device.firmwareVersion = params.firmwareVersion;
  if (params.online !== undefined) device.online = params.online;
  if (params.connected !== undefined) device.connected = params.connected;
  if (params.discovering !== undefined) device.discovering = params.discovering;
  if (params.blueLedStatus !== undefined) device.blueLedStatus = params.blueLedStatus;
  if (params.sessionId !== undefined) device.sessionId = params.sessionId;
  if (params.discoverySource !== undefined) device.discoverySource = params.discoverySource;
  if (params.status !== undefined) device.status = params.status;
  if (params.metadata !== undefined) device.metadata = params.metadata;

  return device;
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
  private _credentials = new Map<string, VerifiableCredential>();
  
  // Required models
  private _leuteModel: LeuteModel | null = null;
  private _deviceDiscoveryModel: DeviceDiscoveryModel | null = null;
  
  // Initialization state
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  
  // Anonymous device owner ID hash (for devices not yet owned)
  private _anonymousOwnerIdHash: SHA256IdHash<Person> | null = null;
  
  // Device list for owned devices
  private _deviceList: DeviceList | null = null;
  private _deviceListHash: SHA256Hash<DeviceList> | null = null;
  
  // Events
  public readonly onDeviceRegistered = new OEvent<(device: Device) => void>();
  public readonly onDeviceCredentialIssued = new OEvent<(credential: VerifiableCredential, device: Device) => void>();
  public readonly onDeviceOwnershipChanged = new OEvent<(device: Device, ownerId: SHA256IdHash<Person>) => void>();
  public readonly onDeviceSettingsChanged = new OEvent<(deviceId: string, settings: DeviceSettings) => void>();
  
  /**
   * Get the singleton instance (survives hot reload)
   */
  public static getInstance(): DeviceModel {
    if (!global.__DeviceModel_instance) {
      debugLogger('Creating new DeviceModel singleton instance');
      global.__DeviceModel_instance = new DeviceModel();
    }
    return global.__DeviceModel_instance;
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
    console.log('[DeviceModel] init() called');

    // Check if already initialized
    if (this._initialized) {
      console.log('[DeviceModel] Already initialized, skipping');
      debugLogger('Already initialized');
      return;
    }

    // Check if already initializing
    if (this._initializing) {
      console.log('[DeviceModel] Initialization already in progress, skipping');
      debugLogger('Initialization already in progress');
      return;
    }

    this._initializing = true;
    console.log('[DeviceModel] Starting initialization...');
    debugLogger('Initializing device model');

    try {
      // Store the leute model
      console.log('[DeviceModel] Storing LeuteModel reference');
      this._leuteModel = leuteModel;

      // Generate anonymous owner ID hash
      console.log('[DeviceModel] Generating anonymous owner ID hash...');
      this._anonymousOwnerIdHash = await this._getAnonymousOwnerIdHash();
      console.log('[DeviceModel] Anonymous owner ID hash:', this._anonymousOwnerIdHash);

      // Get the device discovery model
      console.log('[DeviceModel] Getting DeviceDiscoveryModel instance...');
      try {
        this._deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();

        // Set up event listeners for device discovery
        this._deviceDiscoveryModel.onDeviceDiscovered.listen(this._handleDeviceDiscovered.bind(this));
        this._deviceDiscoveryModel.onDeviceUpdated.listen(this._handleDeviceUpdated.bind(this));
        this._deviceDiscoveryModel.onDeviceLost.listen(this._handleDeviceLost.bind(this));
        console.log('[DeviceModel] ✅ DeviceDiscoveryModel connected');
      } catch (e) {
        console.warn('[DeviceModel] DeviceDiscoveryModel not available:', e);
        debugLogger('DeviceDiscoveryModel not available: %o', e);
        // Continue initialization even without the device discovery model
      }

      // Load or create device list
      console.log('[DeviceModel] Loading or creating device list...');
      await this._loadOrCreateDeviceList();
      console.log('[DeviceModel] Device list loaded/created:', {
        exists: !!this._deviceList,
        count: this._deviceList?.devices?.length || 0
      });

      // Load stored devices
      console.log('[DeviceModel] Loading stored devices...');
      await this._loadStoredDevices();
      console.log('[DeviceModel] Stored devices loaded');

      // Validate and clean cache - remove orphaned devices
      console.log('[DeviceModel] Validating device cache...');
      await this._validateCache();
      console.log('[DeviceModel] Cache validation complete');

      // Mark as initialized
      this._initialized = true;
      this._initializing = false;

      console.log('[DeviceModel] ✅ Initialization complete');
      debugLogger('Device model initialized successfully');
    } catch (error) {
      this._initializing = false;
      console.error('[DeviceModel] ❌ Initialization failed:', error);
      console.error('[DeviceModel] Error stack:', error instanceof Error ? error.stack : 'No stack');
      debugLogger('Initialization failed: %o', error);
      throw error;
    }
  }
  
  /**
   * Get anonymous owner ID hash for unowned devices
   * Uses "anonymous" as the email to create a consistent person ID
   */
  private async _getAnonymousOwnerIdHash(): Promise<SHA256IdHash<Person>> {
    // Create a consistent anonymous person ID hash for unowned devices
    const anonymousPersonObject = { 
      $type$: 'Person', 
      email: 'anonymous' 
    } as const;
    
    const personIdHash = await calculateIdHashOfObj(anonymousPersonObject) as SHA256IdHash<Person>;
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
        const discoveredDevice = this._deviceDiscoveryModel.getDevice(deviceId);
        if (discoveredDevice) {
          // Get device name - use provided name or generate one from ID
          const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;

          // Unclaimed devices (ownerId === undefined) should NOT be persisted as Device objects
          // They only exist in discovery state until claimed
          const owner = discoveredDevice.ownerId;

          if (!owner) {
            debugLogger('Device %s is unclaimed - not creating Device object', deviceId);
            return null;
          }
          
          // Create Device object using factory - ensures all required fields
          const device = createDevice({
            owner,
            name: deviceName,
            deviceId: discoveredDevice.deviceId,
            deviceType: discoveredDevice.deviceType,
            address: discoveredDevice.address,
            port: discoveredDevice.port,
            capabilities: this._parseCapabilities(discoveredDevice.capabilities),
            hasValidCredential: discoveredDevice.hasValidCredential,
            isAuthenticated: discoveredDevice.isAuthenticated,
            firstSeen: discoveredDevice.firstSeen || Date.now(),
            lastSeen: discoveredDevice.lastSeen || Date.now(),
            macAddress: discoveredDevice.macAddress,
            serialNumber: discoveredDevice.serialNumber,
            firmwareVersion: discoveredDevice.firmwareVersion,
            online: discoveredDevice.online,
            connected: discoveredDevice.connected,
            blueLedStatus: discoveredDevice.blueLedStatus,
            sessionId: discoveredDevice.sessionId,
            status: discoveredDevice.status
          });
          
          // Store in cache and persistent storage
          this._devices.set(deviceId, device);
          await this._storeDevice(device);
          
          // Create default settings if not exist
          await this._ensureDeviceSettings(deviceId, deviceName, false);
          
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
   * Remove device ownership
   */
  public async removeDeviceOwnership(deviceId: string): Promise<void> {
    if (!this._initialized) {
      throw new Error('DeviceModel not initialized');
    }

    try {
      console.log(`[DeviceModel] Removing device ownership for ${deviceId}`);
      debugLogger('Removing device ownership for %s', deviceId);

      // Get the device FIRST to find its idHash (before removing from cache)
      const device = await this.getDevice(deviceId);
      if (device) {
        // Calculate the device's idHash
        const deviceIdObject = {
          $type$: 'Device',
          owner: device.owner,
          name: device.name
        } as const;
        const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;

        console.log(`[DeviceModel] Removing device ${deviceId} with idHash ${deviceIdHash} from device list`);
        console.log(`[DeviceModel] Device list before removal: ${this._deviceList?.devices.length || 0} devices`);

        // Remove from device list
        await this._removeFromDeviceList(deviceIdHash);

        console.log(`[DeviceModel] Device list after removal: ${this._deviceList?.devices.length || 0} devices`);
      } else {
        console.warn(`[DeviceModel] Device ${deviceId} not found, cannot calculate idHash for removal`);
      }

      // Now remove from cache
      this._devices.delete(deviceId);
      this._deviceSettings.delete(deviceId);

      // CRITICAL: Invalidate ALL cached devices for this deviceId to prevent resurrection
      // Orphaned Device objects might have been cached under different keys
      console.log(`[DeviceModel] Invalidating cache entries for ${deviceId}`);
      const toDelete: string[] = [];
      for (const [key, cachedDevice] of this._devices.entries()) {
        if (cachedDevice.deviceId === deviceId) {
          toDelete.push(key);
        }
      }
      for (const key of toDelete) {
        this._devices.delete(key);
        console.log(`[DeviceModel] Invalidated cache key: ${key}`);
      }

      console.log(`[DeviceModel] ✅ Removed device ownership for ${deviceId}`);
      debugLogger('Removed device ownership for %s', deviceId);
    } catch (error) {
      console.error(`[DeviceModel] ❌ Error removing device ownership for ${deviceId}:`, error);
      debugLogger('Error removing device ownership: %o', error);
      throw error;
    }
  }

  /**
   * Persist device ownership without sending credentials (for VC-Exchange flow)
   */
  public async persistDeviceOwnership(deviceId: string, ownerId: string): Promise<DeviceRegistrationResult> {
    console.log('[DeviceModel] persistDeviceOwnership() called for device:', deviceId);

    if (!this._initialized) {
      console.error('[DeviceModel] ❌ Cannot persist - DeviceModel not initialized');
      return {
        success: false,
        error: 'DeviceModel not initialized'
      };
    }

    try {
      console.log('[DeviceModel] Persisting device ownership for', deviceId, 'with owner', ownerId);
      debugLogger('Persisting device ownership for %s with owner %s', deviceId, ownerId);

      // Get the device from discovery
      const discoveredDevice = this._deviceDiscoveryModel?.getDevice(deviceId);
      if (!discoveredDevice) {
        console.error('[DeviceModel] ❌ Device not found in discovery');
        return {
          success: false,
          deviceId,
          error: 'Device not found in discovery'
        };
      }

      const personId = ownerId as SHA256IdHash<Person>;

      console.log('[DeviceModel] Creating Device object with owner:', personId);
      debugLogger('Creating Device object with owner: %s', personId);
      
      // Create Device object using factory - ensures all required fields
      const newDevice = createDevice({
        owner: personId,
        name: discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`,
        deviceId: discoveredDevice.deviceId || deviceId,
        deviceType: discoveredDevice.deviceType || 'ESP32',
        address: discoveredDevice.address,
        port: discoveredDevice.port,
        capabilities: this._parseCapabilities(discoveredDevice.capabilities),
        hasValidCredential: true,
        isAuthenticated: true,
        firstSeen: discoveredDevice.firstSeen || Date.now(),
        lastSeen: discoveredDevice.lastSeen || Date.now(),
        macAddress: discoveredDevice.macAddress,
        serialNumber: discoveredDevice.serialNumber,
        firmwareVersion: discoveredDevice.firmwareVersion,
        online: discoveredDevice.online,
        connected: discoveredDevice.connected,
        blueLedStatus: discoveredDevice.blueLedStatus,
        sessionId: discoveredDevice.sessionId,
        status: discoveredDevice.status
      });
      
      console.log('[DeviceModel] Device object to store:', newDevice);
      debugLogger('Device object to store: %o', newDevice);

      // Store the device to get its hash
      console.log('[DeviceModel] Storing device to ONE.core storage...');
      const deviceResult = await storeVersionedObject(newDevice);
      const deviceHash = deviceResult.hash;
      console.log('[DeviceModel] ✅ Stored device with hash:', deviceHash);
      debugLogger('Stored device with hash: %s', deviceHash);

      // Update the cache with the new device
      console.log('[DeviceModel] Adding device to cache');
      this._devices.set(deviceId, newDevice);

      // Calculate the device's idHash for settings and device list
      console.log('[DeviceModel] Calculating device ID hash...');
      const deviceIdObject = {
        $type$: 'Device',
        owner: personId, // Use owner for ID calculation
        name: newDevice.name
      } as const;
      const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;
      console.log('[DeviceModel] Device ID hash:', deviceIdHash);

      // Add to device list
      console.log('[DeviceModel] Adding device to device list...');
      await this._addToDeviceList(deviceIdHash);
      console.log('[DeviceModel] ✅ Device added to device list');
      
      // Create device settings
      const newSettings: DeviceSettings = {
        $type$: 'DeviceSettings',
        forDevice: deviceIdHash,
        deviceId,
        displayName: discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`,
        isConnected: true, // Already connected via VC-Exchange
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
      
      // Emit events
      console.log('[DeviceModel] Emitting ownership change events');
      this.onDeviceOwnershipChanged.emit(newDevice, personId);
      this.onDeviceSettingsChanged.emit(deviceId, newSettings);

      console.log('[DeviceModel] ✅ Device ownership persisted successfully');
      return {
        success: true,
        deviceId,
        credentialId: undefined // No credential sent, VC-Exchange handled it
      };

    } catch (error) {
      console.error('[DeviceModel] ❌ Error persisting device ownership:', error);
      console.error('[DeviceModel] Error stack:', error instanceof Error ? error.stack : 'No stack');
      debugLogger('Error persisting device ownership: %o', error);
      return {
        success: false,
        deviceId,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get a runtime device with discovery state
   */
  public async getRuntimeDevice(deviceId: string): Promise<Device | null> {
    const device = await this.getDevice(deviceId);

    // Get runtime state from discovery
    const discoveryDevice = this._deviceDiscoveryModel?.getDevice(deviceId);

    // If no persisted device but we have discovery data (unclaimed device), return it
    if (!device && discoveryDevice) {
      return createDevice({
        owner: this._anonymousOwnerIdHash!,
        name: discoveryDevice.name || discoveryDevice.deviceId,
        deviceId: discoveryDevice.deviceId,
        deviceType: discoveryDevice.deviceType,
        address: discoveryDevice.address,
        port: discoveryDevice.port,
        capabilities: this._parseCapabilities(discoveryDevice.capabilities),
        hasValidCredential: false,
        isAuthenticated: false,
        firstSeen: discoveryDevice.firstSeen || Date.now(),
        lastSeen: discoveryDevice.lastSeen || Date.now(),
        online: discoveryDevice.online,
        connected: discoveryDevice.connected,
        discovering: this._deviceDiscoveryModel?.isDiscovering(),
        blueLedStatus: discoveryDevice.blueLedStatus,
        sessionId: discoveryDevice.sessionId,
        discoverySource: 'broadcast',
        status: discoveryDevice.status
      });
    }

    if (!device) return null;

    // Update device with current runtime state from discovery
    device.online = discoveryDevice?.online || device.online || false;
    device.connected = discoveryDevice?.connected || device.connected || false;
    device.discovering = this._deviceDiscoveryModel?.isDiscovering() || false;
    device.blueLedStatus = discoveryDevice?.blueLedStatus || device.blueLedStatus;
    device.sessionId = discoveryDevice?.sessionId || device.sessionId;
    device.isAuthenticated = discoveryDevice?.isAuthenticated || device.isAuthenticated;
    device.discoverySource = discoveryDevice ? 'broadcast' : 'stored';
    device.status = discoveryDevice?.status || device.status;

    console.log(`[DeviceModel] getRuntimeDevice(${deviceId}) returning:`, {
      deviceId: device.deviceId,
      owner: device.owner,
      isAuthenticated: device.isAuthenticated,
      connected: device.connected,
      blueLedStatus: device.blueLedStatus,
      hasValidCredential: device.hasValidCredential
    });

    return device;
  }
  
  /**
   * Get all devices with current runtime state
   */
  public async getRuntimeDevices(): Promise<Device[]> {
    const devices = await this.getDevices();
    const allDevices: Device[] = [];
    const seenDeviceIds = new Set<string>();

    // Add persisted devices with runtime state
    for (const device of devices) {
      const deviceWithState = await this.getRuntimeDevice(device.deviceId);
      if (deviceWithState) {
        allDevices.push(deviceWithState);
        seenDeviceIds.add(device.deviceId);
      }
    }

    // Add unclaimed discovered devices (not persisted)
    if (this._deviceDiscoveryModel) {
      const discoveredDevices = this._deviceDiscoveryModel.getDevices();
      for (const discoveredDevice of discoveredDevices) {
        if (seenDeviceIds.has(discoveredDevice.deviceId)) continue;

        // Only include devices without ownership (unclaimed)
        if (!discoveredDevice.ownerId) {
          const unclaimedDevice = createDevice({
            owner: this._anonymousOwnerIdHash!,
            name: discoveredDevice.name || discoveredDevice.deviceId,
            deviceId: discoveredDevice.deviceId,
            deviceType: discoveredDevice.deviceType,
            address: discoveredDevice.address,
            port: discoveredDevice.port,
            capabilities: this._parseCapabilities(discoveredDevice.capabilities),
            hasValidCredential: false,
            isAuthenticated: false,
            firstSeen: discoveredDevice.firstSeen || Date.now(),
            lastSeen: discoveredDevice.lastSeen || Date.now(),
            online: discoveredDevice.online,
            connected: discoveredDevice.connected,
            discovering: this._deviceDiscoveryModel.isDiscovering(),
            blueLedStatus: discoveredDevice.blueLedStatus,
            sessionId: discoveredDevice.sessionId,
            discoverySource: 'broadcast',
            status: discoveredDevice.status
          });
          allDevices.push(unclaimedDevice);
        }
      }
    }

    return allDevices;
  }

  /**
   * Get all known devices
   */
  public async getDevices(): Promise<Device[]> {
    const devices: Device[] = [];
    const seenDeviceIds = new Set<string>();
    
    debugLogger('Getting all devices...');
    console.log('[DeviceModel] Device list status:', {
      hasDeviceList: !!this._deviceList,
      deviceCount: this._deviceList?.devices?.length || 0
    });
    
    // First, load owned devices from the device list
    if (this._deviceList && this._deviceList.devices.length > 0) {
      console.log('[DeviceModel] Loading devices from device list:', this._deviceList.devices);
      for (const deviceIdHash of this._deviceList.devices) {
        try {
          // Try to load from cache first
          const cachedDevice = Array.from(this._devices.values()).find(d => {
            // Calculate its ID hash to compare
            const idObj = { $type$: 'Device', owner: d.owner, name: d.name } as const;
            // Note: We can't await in find, so we'll load from storage if not in cache
            return false; // Force loading from storage for now
          });
          
          if (cachedDevice) {
            devices.push(cachedDevice);
            seenDeviceIds.add(cachedDevice.deviceId);
          } else {
            // Load from storage
            const result = await getObjectByIdHash(deviceIdHash);
            if (result?.obj && result.obj.$type$ === 'Device') {
              const device = result.obj as Device;
              
              // Add ownerId for UI compatibility - this should match owner unless it's anonymous
              (device as any).ownerId = (device.owner === this._anonymousOwnerIdHash) ? undefined : device.owner;
              
              // Cache the loaded device
              this._devices.set(device.deviceId, device);
              devices.push(device);
              seenDeviceIds.add(device.deviceId);
              debugLogger('Loaded device from storage: %s', device.deviceId);
              console.log('[DeviceModel] Loaded owned device from storage:', {
                deviceId: device.deviceId,
                owner: device.owner,
                ownerId: (device as any).ownerId,
                hasValidCredential: device.hasValidCredential
              });
            }
          }
        } catch (error) {
          debugLogger('Could not load device %s: %o', deviceIdHash, error);
        }
      }
    }
    
    // Then add discovered devices that aren't already in the list
    if (this._deviceDiscoveryModel) {
      const discoveredDevices = this._deviceDiscoveryModel.getDevices();
      console.log('[DeviceModel] Discovered devices:', discoveredDevices.length);
      
      // Process each discovered device
      for (const discoveredDevice of discoveredDevices) {
        if (seenDeviceIds.has(discoveredDevice.deviceId)) continue; // Already loaded
        
        // Debug log to understand the discovered device structure
        console.log('[DeviceModel] Processing discovered device:', {
          deviceId: discoveredDevice.deviceId,
          deviceType: discoveredDevice.deviceType,
          name: discoveredDevice.name,
          ownerId: discoveredDevice.ownerId,
          isAuthenticated: discoveredDevice.isAuthenticated,
          hasValidCredential: discoveredDevice.hasValidCredential,
          online: discoveredDevice.online
        });
        
        // Check if we already have this device in cache
        let device = this._devices.get(discoveredDevice.deviceId);
        
        if (!device) {
          const deviceId = discoveredDevice.deviceId;
          // Get device name - use provided name or generate one from ID
          const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;

          // Only persist devices that have real ownership
          // Unclaimed devices (ownerId === undefined) are returned but not persisted
          const owner = discoveredDevice.ownerId;

          if (!owner) {
            console.log(`[DeviceModel] Unclaimed device ${deviceId} - returning from discovery only`);
            // Return unclaimed device from discovery (don't persist)
            device = createDevice({
              owner: this._anonymousOwnerIdHash!,
              name: deviceName,
              deviceId: discoveredDevice.deviceId,
              deviceType: discoveredDevice.deviceType,
              address: discoveredDevice.address,
              port: discoveredDevice.port,
              capabilities: this._parseCapabilities(discoveredDevice.capabilities),
              hasValidCredential: false,
              isAuthenticated: false,
              firstSeen: discoveredDevice.firstSeen || Date.now(),
              lastSeen: discoveredDevice.lastSeen || Date.now(),
              online: discoveredDevice.online,
              connected: discoveredDevice.connected
            });
          } else {
            console.log(`[DeviceModel] ✅ Device ${deviceId} has owner ${owner} - will persist`);

            // Create Device object using factory
            device = createDevice({
              owner,
              name: deviceName,
              deviceId: discoveredDevice.deviceId,
              deviceType: discoveredDevice.deviceType,
              address: discoveredDevice.address,
              port: discoveredDevice.port,
              capabilities: this._parseCapabilities(discoveredDevice.capabilities),
              hasValidCredential: discoveredDevice.hasValidCredential,
              isAuthenticated: discoveredDevice.isAuthenticated,
              firstSeen: discoveredDevice.firstSeen || Date.now(),
              lastSeen: discoveredDevice.lastSeen || Date.now(),
              macAddress: discoveredDevice.macAddress,
              serialNumber: discoveredDevice.serialNumber,
              firmwareVersion: discoveredDevice.firmwareVersion,
              online: discoveredDevice.online,
              connected: discoveredDevice.connected,
              blueLedStatus: discoveredDevice.blueLedStatus,
              sessionId: discoveredDevice.sessionId,
              status: discoveredDevice.status
            });

            // Add ownerId for UI compatibility - this should match owner unless it's anonymous
            (device as any).ownerId = (owner === this._anonymousOwnerIdHash) ? undefined : owner;

            // Store in cache and persistent storage
            this._devices.set(discoveredDevice.deviceId, device);
            await this._storeDevice(device);

            // Ensure default settings exist
            await this._ensureDeviceSettings(discoveredDevice.deviceId, deviceName, false);
          }
        } else {
          console.log(`[DeviceModel] getDevices: Device ${discoveredDevice.deviceId} exists in cache - updating from discovery`);
          // Update existing device with latest discovery information
          device.address = discoveredDevice.address;
          device.port = discoveredDevice.port;
          device.lastSeen = discoveredDevice.lastSeen;
          device.hasValidCredential = discoveredDevice.hasValidCredential;
          device.isAuthenticated = discoveredDevice.isAuthenticated;
          device.capabilities = this._parseCapabilities(discoveredDevice.capabilities);
          device.online = discoveredDevice.online; // Update online status from discovery
          
          // Update optional properties if they exist
          if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
          if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
          if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
          if (discoveredDevice.ownerId) device.ownerId = discoveredDevice.ownerId; // Update ownership info
          
          // Update in storage
          await this._storeDevice(device);
          
          // Update connection state in settings
          await this.updateDeviceConnectionState(discoveredDevice.deviceId, false);
        }
        
        console.log(`[DeviceModel] Adding device ${device.deviceId} to devices array:`, {
          deviceId: device.deviceId,
          owner: device.owner,
          ownerId: (device as any).ownerId,
          isAuthenticated: device.isAuthenticated,
          hasValidCredential: device.hasValidCredential
        });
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
    
    console.log('[DeviceModel] Returning devices (FULL):',devices.map(d => ({
      deviceId: d.deviceId,
      type: d.deviceType,
      owner: d.owner,
      ownerId: (d as any).ownerId,
      isAuthenticated: d.isAuthenticated,
      hasValidCredential: d.hasValidCredential,
      online: d.online
    })));
    
    // Debug: log full device objects if any have undefined deviceId
    const devicesWithUndefinedId = devices.filter(d => !d.deviceId);
    if (devicesWithUndefinedId.length > 0) {
      console.log('[DeviceModel] WARNING: Devices with undefined deviceId:', devicesWithUndefinedId);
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
      const newDevice = createDevice({
        owner: personId,
        name: device.name,
        deviceId: device.deviceId,
        deviceType: device.deviceType,
        address: device.address,
        port: device.port,
        capabilities: device.capabilities,
        hasValidCredential: device.hasValidCredential,
        isAuthenticated: device.isAuthenticated,
        firstSeen: device.firstSeen,
        lastSeen: device.lastSeen,
        macAddress: device.macAddress,
        serialNumber: device.serialNumber,
        credentialId: device.credentialId,
        firmwareVersion: device.firmwareVersion,
        online: device.online,
        connected: device.connected,
        blueLedStatus: device.blueLedStatus,
        sessionId: device.sessionId,
        status: device.status
      });
      
      // Store the device first to get its hash
      const deviceResult = await storeVersionedObject(newDevice);
      const deviceHash = deviceResult.hash;
      debugLogger('Stored device with hash: %s', deviceHash);
      
      // Create credential referencing the device object
      const credential = await this._createDeviceCredential(
        personId,
        deviceHash,  // Pass the device hash instead of deviceId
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
      
      // Store updated device again with credential info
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
        displayName: device.deviceId,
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

      // Add device to DeviceList for persistence
      console.log('[DeviceModel] Adding owned device to DeviceList:', newDeviceIdHash);
      await this._addToDeviceList(newDeviceIdHash);
      console.log('[DeviceModel] ✅ Device added to DeviceList');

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
    deviceHash: SHA256Hash<Device>,
    deviceId: string,
    deviceType: string
  ): Promise<VerifiableCredential> {
    // Generate a unique ID
    const id = `credential-${deviceId}-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    const now = Date.now();
    const validUntil = now + (365 * 24 * 60 * 60 * 1000); // 1 year
    
    // Store the license and get its hash
    const licenseResult = await storeUnversionedObject(DeviceOwnershipLicense);
    const licenseHash = licenseResult.hash as SHA256Hash<License>;
    
    // Create claims map for device ownership
    const claims = new Map<string, any>([
      ['device_id', deviceId],
      ['device_type', deviceType],
      ['ownership', 'owner'],
      ['permissions', ['control', 'configure', 'monitor']]
    ]);
    
    // Create the credential object
    const credential: VerifiableCredential = {
      $type$: 'VerifiableCredential',
      id,
      issuer: ownerId,
      subject: deviceHash,  // Reference to the actual Device object
      credentialType: 'DeviceOwnership',
      claims,
      issuedAt: now,
      validUntil,
      license: licenseHash,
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
    credential: VerifiableCredential,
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
      // Extract claims for device consumption
      const deviceCredential = {
        id: credential.id,
        issuer: credential.issuer.toString(),
        subject: credential.subject.toString(),
        device_id: credential.claims.get('device_id'),
        device_type: credential.claims.get('device_type'),
        issued_at: Math.floor(credential.issuedAt.getTime() / 1000),
        expires_at: credential.validUntil ? Math.floor(credential.validUntil.getTime() / 1000) : 0,
        ownership: credential.claims.get('ownership'),
        permissions: credential.claims.get('permissions').join(','),
        proof: credential.proof,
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
   * Issue organizational ownership credential for device
   * Creates a VC documenting who owns the device and its organizational assignment
   */
  public async issueOrganizationalOwnershipCredential(
    deviceId: string,
    organisationIdHash: SHA256IdHash,
    departmentIdHash: SHA256IdHash,
    roomIdHash: SHA256IdHash
  ): Promise<SHA256Hash<VerifiableCredential>> {
    console.log('[DeviceModel] Issuing organizational ownership credential for', deviceId);

    // Get device
    const device = await this.getDevice(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    // Get current user as issuer
    if (!this._leuteModel) {
      throw new Error('LeuteModel not available');
    }
    const me = await this._leuteModel.me();
    const profile = await me.mainProfile();
    const issuerPersonId = profile.personId;

    // Get device hash to use as subject
    const deviceIdObject = {
      $type$: 'Device',
      owner: device.owner,
      name: device.name
    } as const;
    const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;

    // Create claims about the ownership and organizational assignment
    const claims = new Map<string, any>([
      ['deviceId', deviceId],
      ['owner', device.owner],
      ['organisation', organisationIdHash],
      ['department', departmentIdHash],
      ['room', roomIdHash],
      ['claimedAt', Date.now()]
    ]);

    // Get license hash
    const licenseHash = await calculateHashOfObj(DeviceOwnershipLicense);

    // Create proof (signature of the claims)
    const claimsObj = Object.fromEntries(claims);
    const proof = await createSignature(JSON.stringify(claimsObj));

    // Create and store the credential
    const credentialResult = await createVerifiableCredential(
      issuerPersonId,
      deviceIdHash as SHA256Hash,
      'DeviceOrganizationalOwnership',
      claims,
      licenseHash as SHA256Hash<License>,
      proof
    );

    console.log('[DeviceModel] ✅ Issued organizational ownership credential:', credentialResult.hash);

    // Update device with credential reference
    const updatedDevice = { ...device, credentialId: credentialResult.hash };
    this._devices.set(deviceId, updatedDevice);
    await this._storeDevice(updatedDevice);

    return credentialResult.hash;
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

      console.log(`[DeviceModel] About to store device ${device.deviceId}:`, {
        owner: device.owner,
        name: device.name,
        hasAllRequiredFields: !!(device.$type$ && device.owner && device.name && device.deviceId &&
          device.deviceType && device.address && device.port && device.capabilities &&
          device.hasValidCredential !== undefined && device.isAuthenticated !== undefined &&
          device.firstSeen && device.lastSeen)
      });

      const result = await storeVersionedObject(device);
      console.log(`[DeviceModel] ✅ Stored device ${device.deviceId}:`, {
        hash: result.hash,
        idHash: result.idHash
      });
    } catch (error) {
      console.error(`[DeviceModel] ❌ Error storing device ${device.deviceId}:`, error);
      debugLogger('Error storing device: %o', error);
      throw error;
    }
  }

  /**
   * Update device state and persist it
   */
  public async updateDeviceState(deviceId: string, updates: Partial<Device>): Promise<void> {
    const device = await this.getDevice(deviceId);
    if (!device) {
      console.warn(`[DeviceModel] Cannot update state - device ${deviceId} not found`);
      return;
    }

    // Apply updates
    Object.assign(device, updates);

    // Update cache
    this._devices.set(deviceId, device);

    // Persist to storage
    await this._storeDevice(device);

    console.log(`[DeviceModel] ✅ Updated device state: ${deviceId}`, updates);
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
        displayName: deviceName || device.deviceId,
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
   * Load or create the device list
   */
  private async _loadOrCreateDeviceList(): Promise<void> {
    console.log('[DeviceModel] _loadOrCreateDeviceList() called');
    try {
      if (!this._leuteModel) {
        console.error('[DeviceModel] Cannot load device list - LeuteModel not set');
        return;
      }

      // Get the current user's person ID
      const personId = await this._leuteModel.myMainIdentity();
      if (!personId) {
        console.error('[DeviceModel] Cannot load device list - no person ID available');
        return;
      }

      console.log('[DeviceModel] Loading device list for person:', personId);
      debugLogger('Loading device list for person: %s', personId);

      const deviceListId = {
        $type$: 'DeviceList',
        owner: personId
      } as const;

      const deviceListIdHash = await calculateIdHashOfObj(deviceListId) as SHA256IdHash<DeviceList>;
      console.log('[DeviceModel] Device list ID hash:', deviceListIdHash);
      debugLogger('Device list ID hash: %s', deviceListIdHash);

      try {
        // Try to load existing device list
        console.log('[DeviceModel] Attempting to load existing device list...');
        const result = await getObjectByIdHash(deviceListIdHash);
        if (result?.obj && isDeviceList(result.obj)) {
          this._deviceList = result.obj;
          this._deviceListHash = result.hash;
          console.log('[DeviceModel] ✅ Loaded existing device list with', this._deviceList.devices.length, 'devices');
          debugLogger('Loaded existing device list with %d devices', this._deviceList.devices.length);
          console.log('[DeviceModel] Loaded device list with devices:', this._deviceList.devices);
          return; // Successfully loaded
        }
        console.log('[DeviceModel] No existing device list found in result');
      } catch (error) {
        // Device list doesn't exist yet, create it
        console.log('[DeviceModel] Device list not found, will create new one. Error:', error);
        debugLogger('Device list not found, creating new one: %o', error);
      }

      if (!this._deviceList) {
        // Create new device list
        console.log('[DeviceModel] Creating new empty device list...');
        this._deviceList = {
          $type$: 'DeviceList',
          owner: personId,
          devices: []
        };

        const stored = await storeVersionedObject(this._deviceList);
        this._deviceListHash = stored.hash;
        console.log('[DeviceModel] ✅ Created new device list with hash:', this._deviceListHash);
        debugLogger('Created new device list');
      }
    } catch (error) {
      console.error('[DeviceModel] ❌ Error loading/creating device list:', error);
      console.error('[DeviceModel] Error stack:', error instanceof Error ? error.stack : 'No stack');
      debugLogger('Error loading/creating device list: %o', error);
      // Continue without device list - devices will still work from discovery
    }
  }
  
  /**
   * Add a device to the device list
   */
  private async _addToDeviceList(deviceIdHash: SHA256IdHash<Device>): Promise<void> {
    console.log('[DeviceModel] _addToDeviceList() called with deviceIdHash:', deviceIdHash);

    if (!this._deviceList) {
      console.error('[DeviceModel] ❌ Cannot add device to list - device list not initialized!');
      console.error('[DeviceModel] This should not happen - device list should be created in init()');
      // Try to recover by creating a device list now
      await this._loadOrCreateDeviceList();
      if (!this._deviceList) {
        console.error('[DeviceModel] ❌ Still no device list after recovery attempt');
        return;
      }
    }

    // Check if already in list
    if (this._deviceList.devices.includes(deviceIdHash)) {
      console.log('[DeviceModel] Device already in list, skipping');
      return;
    }

    // Create new device list with added device
    console.log('[DeviceModel] Adding device to list (current count:', this._deviceList.devices.length, ')');
    const newDeviceList: DeviceList = {
      ...this._deviceList,
      devices: [...this._deviceList.devices, deviceIdHash]
    };

    const stored = await storeVersionedObject(newDeviceList);
    this._deviceList = newDeviceList;
    this._deviceListHash = stored.hash;

    console.log('[DeviceModel] ✅ Added device to device list, now', this._deviceList.devices.length, 'devices');
    debugLogger('Added device to device list, now %d devices', this._deviceList.devices.length);
  }
  
  /**
   * Remove a device from the device list
   */
  private async _removeFromDeviceList(deviceIdHash: SHA256IdHash<Device>): Promise<void> {
    if (!this._deviceList) return;
    
    // Check if in list
    if (!this._deviceList.devices.includes(deviceIdHash)) return;
    
    // Create new device list without the device
    const newDeviceList: DeviceList = {
      ...this._deviceList,
      devices: this._deviceList.devices.filter(d => d !== deviceIdHash)
    };
    
    const stored = await storeVersionedObject(newDeviceList);
    this._deviceList = newDeviceList;
    this._deviceListHash = stored.hash;
    
    debugLogger('Removed device from device list, now %d devices', this._deviceList.devices.length);
  }
  
  /**
   * Load stored devices from the ONE object store
   */
  private async _loadStoredDevices(): Promise<void> {
    // This is now handled by loading devices from the device list on demand
  }

  /**
   * Validate cache and remove orphaned devices not in DeviceList
   */
  private async _validateCache(): Promise<void> {
    if (!this._deviceList || this._deviceList.devices.length === 0) {
      // No devices in list, clear entire cache
      const cachedCount = this._devices.size;
      if (cachedCount > 0) {
        console.log(`[DeviceModel] No devices in DeviceList, purging ${cachedCount} orphaned cache entries`);
        this._devices.clear();
      }
      return;
    }

    // Build set of valid device IDs from DeviceList
    const validDeviceIds = new Set<string>();
    for (const deviceIdHash of this._deviceList.devices) {
      try {
        const result = await getObjectByIdHash(deviceIdHash);
        if (result?.obj && result.obj.$type$ === 'Device') {
          const device = result.obj as Device;
          validDeviceIds.add(device.deviceId);
        }
      } catch (err) {
        console.warn('[DeviceModel] Could not load device from DeviceList during validation:', err);
      }
    }

    // Remove cached devices not in DeviceList (orphaned)
    const toDelete: string[] = [];
    for (const [key, cachedDevice] of this._devices.entries()) {
      if (!validDeviceIds.has(cachedDevice.deviceId)) {
        toDelete.push(key);
      }
    }

    if (toDelete.length > 0) {
      console.log(`[DeviceModel] Purging ${toDelete.length} orphaned devices from cache`);
      for (const key of toDelete) {
        const device = this._devices.get(key);
        console.log(`[DeviceModel] Removing orphaned device: ${device?.deviceId} (key: ${key})`);
        this._devices.delete(key);
      }
    }
  }
  
  /**
   * Handle device discovered event from DeviceDiscoveryModel
   */
  private async _handleDeviceDiscovered(discoveredDevice: DiscoveryDevice): Promise<void> {
    console.log(`[DeviceModel] _handleDeviceDiscovered called for ${discoveredDevice.deviceId}:`, {
      ownerId: discoveredDevice.ownerId,
      isAuthenticated: discoveredDevice.isAuthenticated,
      hasValidCredential: discoveredDevice.hasValidCredential
    });
    try {
      // Get existing device or create new one
      const deviceId = discoveredDevice.deviceId;
      let device = this._devices.get(deviceId);

      if (!device) {
        // Get device name - use provided name or generate one from ID
        const deviceName = discoveredDevice.name || `Device-${deviceId.substring(0, 8)}`;

        // Only persist devices with real ownership
        // Unclaimed devices exist only in discovery state, not in storage
        const owner = discoveredDevice.ownerId;

        if (!owner) {
          console.log(`[DeviceModel] ❌ _handleDeviceDiscovered: Device ${deviceId} is unclaimed (ownerId=${owner}) - not persisting`);
          return;
        }

        console.log(`[DeviceModel] ✅ _handleDeviceDiscovered: Device ${deviceId} has owner ${owner} - creating and storing device`);

        // Create Device object using factory - ensures all required fields
        device = createDevice({
          owner,
          name: deviceName,
          deviceId: discoveredDevice.deviceId,
          deviceType: discoveredDevice.deviceType,
          address: discoveredDevice.address,
          port: discoveredDevice.port,
          capabilities: this._parseCapabilities(discoveredDevice.capabilities),
          hasValidCredential: discoveredDevice.hasValidCredential,
          isAuthenticated: discoveredDevice.isAuthenticated,
          firstSeen: Date.now(),
          lastSeen: discoveredDevice.lastSeen,
          macAddress: discoveredDevice.macAddress,
          serialNumber: discoveredDevice.serialNumber,
          firmwareVersion: discoveredDevice.firmwareVersion,
          online: discoveredDevice.online,
          connected: discoveredDevice.connected,
          blueLedStatus: discoveredDevice.blueLedStatus,
          sessionId: discoveredDevice.sessionId,
          status: discoveredDevice.status
        });
        
        // Add ownerId for UI compatibility - this should match owner unless it's anonymous
        (device as any).ownerId = (owner === this._anonymousOwnerIdHash) ? undefined : owner;
        
        // Add optional properties if they exist
        if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
        if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
        if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;
        
        // Store in cache and persistent storage
        console.log(`[DeviceModel] Storing device ${deviceId} to cache and storage...`);
        this._devices.set(deviceId, device);
        await this._storeDevice(device);
        console.log(`[DeviceModel] ✅ Device ${deviceId} stored successfully`);

        // Calculate deviceIdHash and add to DeviceList
        const deviceIdObject = {
          $type$: 'Device',
          owner,
          name: deviceName
        } as const;
        const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;
        console.log(`[DeviceModel] Adding device ${deviceId} to DeviceList with idHash ${deviceIdHash}`);
        await this._addToDeviceList(deviceIdHash);

        // Ensure default settings exist with connection state
        await this._ensureDeviceSettings(
          deviceId,
          deviceName,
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
  private async _handleDeviceUpdated(discoveredDevice: DiscoveryDevice): Promise<void> {
    console.log(`[DeviceModel] _handleDeviceUpdated called for ${discoveredDevice.deviceId}:`, {
      ownerId: discoveredDevice.ownerId,
      isAuthenticated: discoveredDevice.isAuthenticated,
      hasValidCredential: discoveredDevice.hasValidCredential
    });
    try {
      // Try to get from cache first
      const deviceId = discoveredDevice.deviceId;
      let device = this._devices.get(deviceId);
      
      if (device) {
        console.log(`[DeviceModel] _handleDeviceUpdated: Device ${deviceId} exists in cache`);
        // Check if ownership changed (owner is an isId field, so this creates a new object)
        const oldOwner = device.owner;
        const newOwner = discoveredDevice.ownerId;

        if (newOwner && oldOwner !== newOwner) {
          // Ownership changed - create new Device object (owner is isId field)
          console.log(`[DeviceModel] Device ${deviceId} ownership transfer: ${oldOwner} → ${newOwner}`);

          // Create new device object with new owner
          const newDevice = createDevice({
            owner: newOwner as SHA256IdHash<Person>,
            name: device.name,
            deviceId: device.deviceId,
            deviceType: device.deviceType,
            address: device.address,
            port: device.port,
            capabilities: device.capabilities,
            hasValidCredential: discoveredDevice.hasValidCredential,
            isAuthenticated: discoveredDevice.isAuthenticated,
            firstSeen: device.firstSeen,
            lastSeen: discoveredDevice.lastSeen,
            macAddress: device.macAddress,
            serialNumber: device.serialNumber,
            credentialId: device.credentialId,
            firmwareVersion: device.firmwareVersion,
            online: discoveredDevice.online,
            connected: device.connected,
            blueLedStatus: device.blueLedStatus,
            sessionId: device.sessionId,
            status: device.status
          });

          // Update cache and storage
          this._devices.set(deviceId, newDevice);
          await this._storeDevice(newDevice);

          // Emit ownership change event
          this.onDeviceOwnershipChanged.emit(newDevice, newOwner as SHA256IdHash<Person>);
          return;
        }

        // No ownership change - update mutable properties only
        device.address = discoveredDevice.address;
        device.port = discoveredDevice.port;
        device.lastSeen = discoveredDevice.lastSeen;
        device.hasValidCredential = discoveredDevice.hasValidCredential;
        device.isAuthenticated = discoveredDevice.isAuthenticated;
        device.capabilities = this._parseCapabilities(discoveredDevice.capabilities);
        device.online = discoveredDevice.online;

        // Update optional properties if they exist
        if (discoveredDevice.macAddress) device.macAddress = discoveredDevice.macAddress;
        if (discoveredDevice.serialNumber) device.serialNumber = discoveredDevice.serialNumber;
        if (discoveredDevice.firmwareVersion) device.firmwareVersion = discoveredDevice.firmwareVersion;

        // Update in storage
        console.log(`[DeviceModel] Updating device ${deviceId} in storage...`);
        await this._storeDevice(device);
        console.log(`[DeviceModel] ✅ Device ${deviceId} updated in storage`);

        // Update connection state in settings
        const isConnected = typeof discoveredDevice.connected === 'boolean' ? discoveredDevice.connected : false;
        await this.updateDeviceConnectionState(deviceId, isConnected);
      } else {
        console.log(`[DeviceModel] _handleDeviceUpdated: Device ${deviceId} NOT in cache - calling _handleDeviceDiscovered`);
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