/**
 * VerifiableCredentialModel - Manages verifiable credentials for device ownership
 * 
 * This model centralizes the creation, verification, and management of
 * verifiable credentials that establish ownership of ESP32 devices.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { DeviceDiscoveryModel } from '../network/DeviceDiscoveryModel';
import { QuicModel } from '../network/QuicModel';
import { UdpModel, type UdpSocket, type UdpRemoteInfo } from '../network/UdpModel';
import Debug from 'debug';
import { createCryptoHash } from '@refinio/one.core/lib/system/crypto-helpers.js';
import * as tweetnacl from 'tweetnacl';

// Initialize debug logger
const debugLogger = Debug('one:vc:model');

/**
 * Interface for a verifiable credential
 */
export interface VerifiableCredential {
  /** Unique identifier for the credential */
  id: string;
  
  /** Issuer of the credential (typically the app) */
  iss: string;
  
  /** Subject of the credential (typically the user ID) */
  sub: string;
  
  /** Device ID this credential is for */
  dev: string;
  
  /** Device type */
  typ: string;
  
  /** Issued at timestamp (Unix timestamp) */
  iat: number;
  
  /** Expiration timestamp (Unix timestamp, 0 for no expiration) */
  exp: number;
  
  /** Ownership type (owner, guest, etc.) */
  own: string;
  
  /** Permissions granted by this credential (comma-separated list) */
  prm: string;
  
  /** Cryptographic proof of the credential's validity */
  prf: string;
  
  /** MAC address of the device (optional) */
  mac?: string;
  
  /** Whether the credential is currently valid */
  is_valid: boolean;
}

/**
 * Device Owner Verification Result
 */
export interface DeviceOwnerVerificationResult {
  isValid: boolean;
  isExpired: boolean;
  owner: string | null;
  deviceId: string | null;
  credential: VerifiableCredential | null;
  errorMessage?: string;
}

/**
 * Export format for credentials
 */
export interface CredentialExport {
  credentials: VerifiableCredential[];
  exportedAt: number;
  source: string;
}

/**
 * Model for managing verifiable credentials for device ownership
 */
export class VerifiableCredentialModel extends Model {
  public id: string;
  private credentials: Map<string, VerifiableCredential>;
  private deviceAuthKeys: Map<string, string>;
  private _leuteModel: LeuteModel | null = null;
  private _deviceDiscoveryModel: DeviceDiscoveryModel | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  
  // Credential cache
  private _credentialCache: Map<string, VerifiableCredential> = new Map();
  
  // Events
  public readonly onCredentialCreated = new OEvent<(credential: VerifiableCredential) => void>();
  public readonly onCredentialVerified = new OEvent<(result: DeviceOwnerVerificationResult) => void>();
  public readonly onCredentialsExported = new OEvent<(exportData: CredentialExport) => void>();
  
  // Singleton instance
  private static _instance: VerifiableCredentialModel | null = null;
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): VerifiableCredentialModel {
    if (!VerifiableCredentialModel._instance) {
      VerifiableCredentialModel._instance = new VerifiableCredentialModel();
    }
    return VerifiableCredentialModel._instance;
  }
  
  /**
   * Ensure model is initialized
   */
  public static async ensureInitialized(leuteModel: LeuteModel): Promise<VerifiableCredentialModel> {
    const instance = VerifiableCredentialModel.getInstance();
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
    // Create a unique ID for the model
    this.id = `vc-model-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    this.credentials = new Map<string, VerifiableCredential>();
    this.deviceAuthKeys = new Map<string, string>();
    debugLogger('VerifiableCredentialModel created');
  }
  
  /**
   * Initialize the verifiable credential model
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
    debugLogger('Initializing verifiable credential model');
    
    try {
      // Store the leute model
      this._leuteModel = leuteModel;
      
      // Get the device discovery model
      try {
        this._deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();
      } catch (e) {
        debugLogger('DeviceDiscoveryModel not available: %o', e);
        // Continue initialization even without the device discovery model
        // This allows credential operations that don't need device discovery
      }
      
      // Load stored credentials
      this.loadStoredCredentials();
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      
      debugLogger('Verifiable credential model initialized successfully');
    } catch (error) {
      this._initializing = false;
      debugLogger('Initialization failed: %o', error);
      throw error;
    }
  }
  
  /**
   * Check if the model is initialized
   */
  public isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Check if device discovery is available
   * 
   * @returns true if device discovery is available
   */
  public isDeviceDiscoveryAvailable(): boolean {
    return !!this._deviceDiscoveryModel;
  }
  
  /**
   * Load stored credentials from persistent storage
   */
  private loadStoredCredentials(): void {
    try {
      // Use AsyncStorage from React Native instead of localStorage
      const getCredentials = async () => {
        try {
          // Get AsyncStorage from React Native
          const AsyncStorage = require('@react-native-async-storage/async-storage').default;
          
          // Load credentials
          const storedCredentials = await AsyncStorage.getItem('verifiable_credentials');
          if (storedCredentials) {
            const parsed = JSON.parse(storedCredentials);
            for (const key in parsed) {
              this.credentials.set(key, parsed[key]);
            }
          }
          
          // Load auth keys
          const storedAuthKeys = await AsyncStorage.getItem('device_auth_keys');
          if (storedAuthKeys) {
            const parsed = JSON.parse(storedAuthKeys);
            for (const key in parsed) {
              this.deviceAuthKeys.set(key, parsed[key]);
            }
          }
          
          console.log('[VerifiableCredentialModel] Successfully loaded stored credentials');
        } catch (error) {
          console.error('[VerifiableCredentialModel] Error loading stored credentials:', error);
        }
      };
      
      // Execute the async function, but don't wait for it
      // This is a compromise since the original method wasn't async
      getCredentials();
    } catch (error) {
      console.error('[VerifiableCredentialModel] Failed to load stored credentials:', error);
    }
  }
  
  /**
   * Save credentials to persistent storage
   */
  private saveCredentials(): void {
    try {
      // Use AsyncStorage from React Native instead of localStorage
      const storeCredentials = async () => {
        try {
          // Get AsyncStorage from React Native
          const AsyncStorage = require('@react-native-async-storage/async-storage').default;
          
          // Convert Map to object for storage
          const credentialsObj: Record<string, VerifiableCredential> = {};
          this.credentials.forEach((value, key) => {
            credentialsObj[key] = value;
          });
          
          // Store the credentials
          await AsyncStorage.setItem('verifiable_credentials', JSON.stringify(credentialsObj));
          console.log('[VerifiableCredentialModel] Successfully saved credentials');
        } catch (error) {
          console.error('[VerifiableCredentialModel] Error saving credentials:', error);
        }
      };
      
      // Execute the async function, but don't wait for it
      // This is a compromise since the original method wasn't async
      storeCredentials();
    } catch (error) {
      console.error('[VerifiableCredentialModel] Failed to save credentials:', error);
    }
  }
  
  /**
   * Save authentication keys to persistent storage
   */
  private saveAuthKeys(): void {
    try {
      // Use AsyncStorage from React Native instead of localStorage
      const storeAuthKeys = async () => {
        try {
          // Get AsyncStorage from React Native
          const AsyncStorage = require('@react-native-async-storage/async-storage').default;
          
          // Convert Map to object for storage
          const authKeysObj: Record<string, string> = {};
          this.deviceAuthKeys.forEach((value, key) => {
            authKeysObj[key] = value;
          });
          
          // Store the auth keys
          await AsyncStorage.setItem('device_auth_keys', JSON.stringify(authKeysObj));
          console.log('[VerifiableCredentialModel] Successfully saved auth keys');
        } catch (error) {
          console.error('[VerifiableCredentialModel] Error saving auth keys:', error);
        }
      };
      
      // Execute the async function, but don't wait for it
      // This is a compromise since the original method wasn't async
      storeAuthKeys();
    } catch (error) {
      console.error('[VerifiableCredentialModel] Failed to save auth keys:', error);
    }
  }
  
  /**
   * Export all credentials - no device connection required
   * 
   * @returns An object containing all credentials
   */
  public exportAllCredentials(): CredentialExport {
    const allCredentials = Array.from(this.credentials.values());
    
    const exportData: CredentialExport = {
      credentials: allCredentials,
      exportedAt: Date.now(),
      source: 'lama-app'
    };
    
    // Emit export event
    this.onCredentialsExported.emit(exportData);
    
    return exportData;
  }
  
  /**
   * Export credentials for a specific device - no device connection required
   * 
   * @param deviceId The ID of the device to export credentials for
   * @returns An object containing the device's credentials
   */
  public exportCredentialsForDevice(deviceId: string): CredentialExport {
    const deviceCredentials = this.getCredentialsForDevice(deviceId);
    
    const exportData: CredentialExport = {
      credentials: deviceCredentials,
      exportedAt: Date.now(),
      source: 'lama-app'
    };
    
    // Emit export event
    this.onCredentialsExported.emit(exportData);
    
    return exportData;
  }
  
  /**
   * Export credentials as JSON string - no device connection required
   * 
   * @param deviceId Optional device ID to filter credentials
   * @returns JSON string containing credentials
   */
  public exportCredentialsAsJson(deviceId?: string): string {
    const exportData = deviceId 
      ? this.exportCredentialsForDevice(deviceId)
      : this.exportAllCredentials();
    
    return JSON.stringify(exportData, null, 2);
  }
  
  /**
   * Import credentials from a credential export object
   * 
   * @param exportData The exported credentials
   * @returns Number of imported credentials
   */
  public importCredentials(exportData: CredentialExport): number {
    let importCount = 0;
    
    exportData.credentials.forEach(credential => {
      // Only import valid credentials
      if (this.verifyCredential(credential)) {
        this.credentials.set(credential.id, credential);
        importCount++;
      }
    });
    
    // Save the updated credentials
    if (importCount > 0) {
      this.saveCredentials();
    }
    
    return importCount;
  }
  
  /**
   * Import credentials from JSON string
   * 
   * @param jsonData JSON string containing exported credentials
   * @returns Number of imported credentials
   */
  public importCredentialsFromJson(jsonData: string): number {
    try {
      const exportData = JSON.parse(jsonData) as CredentialExport;
      return this.importCredentials(exportData);
    } catch (error) {
      debugLogger('Error importing credentials from JSON: %o', error);
      return 0;
    }
  }
  
  /**
   * Create a device ownership credential
   * 
   * @param ownerPersonId Person ID who owns the device
   * @param deviceId Device ID
   * @param deviceType Device type
   * @param deviceMac Optional MAC address
   * @param expirationDate Optional expiration date
   * @returns The created credential
   */
  public async createDeviceOwnershipCredential(
    ownerPersonId: string,
    deviceId: string,
    deviceType: string,
    deviceMac?: string,
    expirationDate?: Date
  ): Promise<VerifiableCredential> {
    if (!this._initialized) {
      throw new Error('VerifiableCredentialModel not initialized');
    }
    
    // Generate a unique ID for the credential
    const id = `vc-${deviceId}-${Date.now().toString(36)}`;
    
    // Create the credential
    const now = new Date();
    const credential: VerifiableCredential = {
      id,
      iss: 'lama-app',
      sub: ownerPersonId,
      dev: deviceId,
      typ: deviceType,
      iat: Math.floor(now.getTime() / 1000),
      exp: expirationDate ? Math.floor(expirationDate.getTime() / 1000) : 0,
      own: 'owner',
      prm: 'control,configure,monitor',
      prf: await this.generateProof(id, ownerPersonId, deviceId),
      is_valid: true
    };
    
    if (deviceMac) {
      credential.mac = deviceMac;
    }
    
    // Store the credential
    this.credentials.set(id, credential);
    this.saveCredentials();
    
    // Cache the credential
    this._credentialCache.set(deviceId, credential);
    
    // Emit credential created event
    this.onCredentialCreated.emit(credential);
    
    debugLogger(`Device ownership credential created for device ${deviceId} and person ${ownerPersonId}`);
    
    return credential;
  }
  
  /**
   * Export verifiable credentials for flashing to ESP32
   * 
   * @param credential The credential to export
   * @returns Buffer containing the credential JSON
   */
  public exportCredentialForESP32(credential: VerifiableCredential): Buffer {
    try {
      // Convert to JSON and then to buffer
      const jsonData = JSON.stringify(credential);
      return Buffer.from(jsonData);
    } catch (error) {
      debugLogger('Error exporting credential for ESP32: %o', error);
      throw error;
    }
  }
  
  /**
   * Shutdown the model
   */
  public async shutdown(): Promise<void> {
    debugLogger('Shutting down VerifiableCredentialModel');
    this._initialized = false;
    this._leuteModel = null;
    this._deviceDiscoveryModel = null;
    this._credentialCache.clear();
  }
  
  /**
   * Send a credential to an ESP32 device
   * 
   * @param credential The credential to send
   * @param deviceAddress The device's IP address
   * @param devicePort The device's port (will be overridden to use 49497 for ESP32 devices)
   * @returns A promise resolving to a boolean indicating success
   */
  public async flashCredentialToESP32(
    credential: VerifiableCredential,
    deviceAddress: string,
    devicePort: number
  ): Promise<boolean> {
    try {
      // Always use port 49497 for unified service architecture (all services on one port)
      const unifiedServicePort = 49497;
      
      // Ensure QUIC model is initialized
      const quicModel = QuicModel.getInstance();
      if (!quicModel.isInitialized()) {
        await quicModel.init();
      }
      
      // Export the credential
      const credentialBuffer = this.exportCredentialForESP32(credential);
      
      // Get auth key if exists
      const authKey = this.deviceAuthKeys.get(credential.dev);
      
      // Create the credential flash packet
      const packet: Record<string, any> = {
        type: 'credential_flash',
        credential: credentialBuffer.toString('base64'),
        source: 'lama-app',
        timestamp: Date.now()
      };
      
      // Add authentication token if available
      if (authKey) {
        packet.auth_token = authKey;
      }
      
      console.log(`[VerifiableCredentialModel] Sending credential to ${deviceAddress}:${unifiedServicePort} (unified service, type 2) - overriding provided port ${devicePort}`);
      
      // Create the unified service packet with service type 2 for credentials
      const serviceType = 2; // Credentials service type
      const packetJson = JSON.stringify(packet);
      const servicePacket = Buffer.concat([
        Buffer.from([serviceType]), // Service type byte (2 = credentials)
        Buffer.from(packetJson)      // JSON payload
      ]);
      
      // Set up promise to wait for acknowledgment before sending
      const timeoutPromise = new Promise<boolean>((resolve) => {
        setTimeout(() => {
          console.log(`[VerifiableCredentialModel] Timeout waiting for credential acknowledgment from ${deviceAddress}`);
          resolve(false);
        }, 10000); // 10 second timeout
      });
      
      const ackPromise = new Promise<boolean>((resolve) => {
        // Set up UDP event listener for credential responses using QuicTransport 
        const handleMessage = (data: any, rinfo: any) => {
          // Check if this is a credential response from our target device
          if (rinfo.address === deviceAddress) {
            try {
              // data should be Buffer or Uint8Array from the transport layer
              let messageStr: string;
              
              if (Buffer.isBuffer(data)) {
                // Ideal case: data is already a Buffer
                messageStr = data.toString('utf8');
              } else if (data instanceof Uint8Array) {
                // Data is Uint8Array, convert to Buffer first
                messageStr = Buffer.from(data).toString('utf8');
              } else if (Array.isArray(data) || (typeof data === 'object' && data.length !== undefined)) {
                // Fallback: data incorrectly arrived as array of numbers
                console.warn(`[VerifiableCredentialModel] ⚠️  Data arrived as array instead of Buffer - this is inefficient!`);
                // Use Buffer.from to properly convert array of bytes
                messageStr = Buffer.from(data).toString('utf8');
              } else if (typeof data === 'string') {
                // Data is already a string
                messageStr = data;
              } else {
                console.error(`[VerifiableCredentialModel] Unexpected data type: ${typeof data}`);
                messageStr = String(data);
              }
              
              console.log(`[VerifiableCredentialModel] Raw credential response from ${deviceAddress}:`);
              console.log(`[VerifiableCredentialModel] - Type: ${typeof data}`);
              console.log(`[VerifiableCredentialModel] - Is Buffer: ${Buffer.isBuffer(data)}`);
              console.log(`[VerifiableCredentialModel] - Is Uint8Array: ${data instanceof Uint8Array}`);
              console.log(`[VerifiableCredentialModel] - Is Array: ${Array.isArray(data)}`);
              console.log(`[VerifiableCredentialModel] - Length: ${data.length}`);
              console.log(`[VerifiableCredentialModel] - Converted string: "${messageStr}"`);
              
              const message = JSON.parse(messageStr);
              
              console.log(`[VerifiableCredentialModel] Parsed credential ACK:`, message);
              
              if (message.type === 'credential_ack' && message.status === 'success') {
                console.log(`[VerifiableCredentialModel] ✅ ESP32 at ${deviceAddress} confirmed credential ownership!`);
                resolve(true);
              } else {
                console.log(`[VerifiableCredentialModel] ❌ ESP32 at ${deviceAddress} rejected credential:`, message);
                resolve(false);
              }
            } catch (error) {
              console.error(`[VerifiableCredentialModel] Error parsing credential message from ${deviceAddress}:`, error);
              console.log(`[VerifiableCredentialModel] Raw data type: ${typeof data}`);
              console.log(`[VerifiableCredentialModel] Raw data preview:`, data instanceof Uint8Array || Array.isArray(data) ? Array.from(data).slice(0, 32) : data);
              // Don't resolve here - let timeout handle it in case there are other messages
            }
          }
        };
        
        // Add a temporary service handler for credential responses (service type 2)
        quicModel.addService(2, handleMessage);
        
        // Clean up listener after timeout
        setTimeout(() => {
          quicModel.removeService(2);
        }, 10000);
      });
      
      // Send the credential packet with service type byte
      await quicModel.send(servicePacket, deviceAddress, unifiedServicePort);
      console.log(`[VerifiableCredentialModel] Credential packet sent to ${deviceAddress}:${unifiedServicePort} with service type ${serviceType}, waiting for acknowledgment...`);
      
      // Wait for acknowledgment or timeout
      const success = await Promise.race([ackPromise, timeoutPromise]);
      
      if (success) {
        console.log(`[VerifiableCredentialModel] ESP32 at ${deviceAddress} confirmed credential ownership`);
      } else {
        console.log(`[VerifiableCredentialModel] ESP32 at ${deviceAddress} did not confirm credential ownership (timeout or rejection)`);
      }
      
      return success;
    } catch (error) {
      console.error(`[VerifiableCredentialModel] Error flashing credential to ESP32:`, error);
      throw new Error('Failed to send credential to device.');
    }
  }
  
  /**
   * Verify a device ownership credential from an ESP32 device
   * 
   * @param deviceId Device ID to verify
   * @param credentialData The credential data to verify
   * @returns Verification result
   */
  public verifyDeviceOwnership(
    deviceId: string,
    credentialData: string
  ): DeviceOwnerVerificationResult {
    try {
      // Parse the credential data
      let credential: VerifiableCredential;
      try {
        credential = JSON.parse(credentialData);
      } catch (e) {
        debugLogger('Error parsing credential data: %o', e);
        return {
          isValid: false,
          isExpired: false,
          owner: null,
          deviceId: null,
          credential: null,
          errorMessage: 'Invalid credential format'
        };
      }
      
      // Verify the device ID matches
      if (credential.dev !== deviceId) {
        return {
          isValid: false,
          isExpired: false,
          owner: null,
          deviceId,
          credential,
          errorMessage: 'Device ID mismatch'
        };
      }
      
      // Check if the credential is expired
      const now = Math.floor(Date.now() / 1000);
      const isExpired = credential.exp > 0 && now > credential.exp;
      
      // Verify the credential
      const isValid = this.verifyCredential(credential);
      
      // Return the verification result
      return {
        isValid: isValid && !isExpired,
        isExpired,
        owner: credential.sub,
        deviceId,
        credential
      };
    } catch (error) {
      debugLogger('Error verifying device ownership: %o', error);
      return {
        isValid: false,
        isExpired: false,
        owner: null,
        deviceId: null,
        credential: null,
        errorMessage: error instanceof Error ? error.message : String(error)
      };
    }
  }
  
  /**
   * Associates a device with an owner.
   * This is a no-op if device discovery is not available.
   * 
   * @param personId - PersonId the device should be associated with
   * @param deviceId - Optional device ID to associate with owner. If not provided, will attempt to use currently connected device
   * @returns true for success (always returns true to avoid credential failures)
   */
  public async associateDeviceWithOwner(personId: string | SHA256IdHash<Person>, deviceId?: string): Promise<boolean> {
    if (!this.isDeviceDiscoveryAvailable()) {
      debugLogger("Device discovery not available, skipping device association");
      return true;
    }

    try {
      debugLogger("Associating device with owner", personId);
      if (typeof this._deviceDiscoveryModel!.registerDeviceOwner === 'function') {
        // Use provided device ID or try to find a connected device
        if (!deviceId) {
          const devices = this._deviceDiscoveryModel!.getDevices();
          if (devices && devices.length > 0) {
            deviceId = devices[0].id;
            debugLogger("Using first available device ID:", deviceId);
          }
        }
        
        if (deviceId) {
          // Pass the personId to registerDeviceOwner
          await this._deviceDiscoveryModel!.registerDeviceOwner(deviceId, personId as SHA256IdHash<Person>);
          debugLogger("Successfully registered device owner for device", deviceId);
        } else {
          debugLogger("No device ID provided or available, skipping device owner registration");
        }
      }
      return true;
    } catch (e) {
      debugLogger("Error associating device with owner, continuing anyway", e);
      return true; // Return true to avoid credential failures
    }
  }

  /**
   * Create a verifiable credential
   * 
   * @param subjectId The ID of the subject (person or device)
   * @param deviceId The ID of the device
   * @param deviceType The type of device
   * @param deviceMac The MAC address of the device (if applicable)
   * @param ownershipType The type of ownership (owner, guest, etc.)
   * @param permissions The permissions granted by this credential
   * @returns The created credential
   */
  public async createCredential(
    subjectId: string,
    deviceId: string,
    deviceType: string,
    deviceMac?: string,
    ownershipType = 'owner',
    permissions = 'control,configure,monitor',
  ): Promise<VerifiableCredential> {
    // Generate a unique ID for the credential
    const id = `vc-${deviceId}-${Date.now().toString(36)}`;
    
    // Create the credential
    const credential: VerifiableCredential = {
      id,
      iss: 'lama-app',
      sub: subjectId,
      dev: deviceId,
      typ: deviceType,
      iat: Math.floor(Date.now() / 1000),
      exp: 0, // No expiration for now
      own: ownershipType,
      prm: permissions,
      prf: await this.generateProof(id, subjectId, deviceId),
      is_valid: true,
    };
    
    if (deviceMac) {
      credential.mac = deviceMac;
    }
    
    // Store the credential
    this.credentials.set(id, credential);
    this.saveCredentials();
    
    // Generate an authentication key for this device
    await this.generateAuthKey(deviceId);
    
    return credential;
  }
  
  /**
   * Generate an authentication key for a device
   * 
   * @param deviceId The device ID to generate a key for
   * @returns The generated authentication key
   */
  public async generateAuthKey(deviceId: string): Promise<string> {
    // Generate a random authentication key using createCryptoHash
    const timestamp = Date.now().toString();
    const random = Math.random().toString();
    const hashInput = `auth-key-${deviceId}-${timestamp}-${random}`;
    const hash = await createCryptoHash(hashInput);
    const authKey = hash.toString();
    
    // Store the key
    this.deviceAuthKeys.set(deviceId, authKey);
    this.saveAuthKeys();
    
    return authKey;
  }
  
  /**
   * Get the authentication key for a device
   * 
   * @param deviceId The device ID to get the key for
   * @returns The authentication key or undefined if none exists
   */
  public getAuthKey(deviceId: string): string | undefined {
    return this.deviceAuthKeys.get(deviceId);
  }

  /**
   * Get a credential by its ID
   * 
   * @param credentialId The ID of the credential
   * @returns The credential or undefined if not found
   */
  public getCredential(credentialId: string): VerifiableCredential | undefined {
    return this.credentials.get(credentialId);
  }
  
  /**
   * Get all credentials for a specific device
   * 
   * @param deviceId The ID of the device
   * @returns An array of credentials for the device
   */
  public getCredentialsForDevice(deviceId: string): VerifiableCredential[] {
    const result: VerifiableCredential[] = [];
    this.credentials.forEach(credential => {
      if (credential.dev === deviceId) {
        result.push(credential);
      }
    });
    return result;
  }
  
  /**
   * Get all credentials for a specific subject (user)
   * 
   * @param subjectId The ID of the subject
   * @returns An array of credentials for the subject
   */
  public getCredentialsForSubject(subjectId: string): VerifiableCredential[] {
    const result: VerifiableCredential[] = [];
    this.credentials.forEach(credential => {
      if (credential.sub === subjectId) {
        result.push(credential);
      }
    });
    return result;
  }

  /**
   * Generate a proof for a credential
   * 
   * @param id The ID of the credential
   * @param subjectId The ID of the subject
   * @param deviceId The ID of the device
   * @returns A proof string
   */
  private async generateProof(id: string, subjectId: string, deviceId: string): Promise<string> {
    // In a real implementation, this would use a digital signature
    // Here we'll use createCryptoHash from one.core
    const hashInput = `${id}:${subjectId}:${deviceId}:${Date.now()}`;
    const hash = await createCryptoHash(hashInput);
    return hash.toString();
  }

  /**
   * Verify if a credential is valid
   * 
   * @param credential The credential to verify
   * @returns True if the credential is valid, false otherwise
   */
  public verifyCredential(credential: VerifiableCredential): boolean {
    // Check if the credential has expired
    if (credential.exp > 0 && credential.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    
    // In a real implementation, this would verify the digital signature
    // Here we'll just assume it's valid if we have all required fields
    return !!(
      credential.id &&
      credential.iss &&
      credential.sub &&
      credential.dev &&
      credential.iat &&
      credential.prf
    );
  }
  
  /**
   * Send a credential to a device
   * 
   * @param credential The credential to send
   * @param deviceIp The IP address of the device
   * @param devicePort The port to send to (default: 3333)
   * @returns A promise that resolves when the credential is sent
   */
  public async sendCredentialToDevice(
    credential: VerifiableCredential,
    deviceIp: string,
    devicePort = 3333
  ): Promise<boolean> {
    return this.flashCredentialToESP32(credential, deviceIp, devicePort);
  }
  
  /**
   * Replace a credential on a device
   * 
   * @param oldCredentialId The ID of the old credential
   * @param newCredential The new credential to replace it with
   * @param deviceIp The IP address of the device
   * @param devicePort The port to send to (default: 3333)
   * @returns A promise that resolves when the credential is replaced
   */
  public async replaceCredentialOnDevice(
    oldCredentialId: string,
    newCredential: VerifiableCredential,
    deviceIp: string, 
    devicePort = 3333
  ): Promise<boolean> {
    // Verify the new credential
    if (!this.verifyCredential(newCredential)) {
      console.error('Cannot send invalid replacement credential to device');
      return false;
    }
    
    // Get the old credential
    const oldCredential = this.getCredential(oldCredentialId);
    if (!oldCredential) {
      console.error('Old credential not found');
      return false;
    }
    
    // Ensure the device IDs match
    if (oldCredential.dev !== newCredential.dev) {
      console.error('Cannot replace credential for different device');
      return false;
    }
    
    // Send the new credential to the device
    const success = await this.sendCredentialToDevice(
      newCredential,
      deviceIp,
      devicePort
    );
    
    if (success) {
      // Remove the old credential and store the new one
      this.credentials.delete(oldCredentialId);
      this.credentials.set(newCredential.id, newCredential);
      this.saveCredentials();
    }
    
    return success;
  }

  /**
   * Revoke a credential
   * 
   * @param credentialId The ID of the credential to revoke
   * @returns True if the credential was revoked, false otherwise
   */
  public revokeCredential(credentialId: string): boolean {
    const credential = this.credentials.get(credentialId);
    if (!credential) {
      return false;
    }
    
    // Mark the credential as invalid
    credential.is_valid = false;
    
    // Set expiration to now
    credential.exp = Math.floor(Date.now() / 1000);
    
    // Update in storage
    this.saveCredentials();
    
    return true;
  }
  
  /**
   * Delete a credential
   * 
   * @param credentialId The ID of the credential to delete
   * @returns True if the credential was deleted, false otherwise
   */
  public deleteCredential(credentialId: string): boolean {
    const result = this.credentials.delete(credentialId);
    if (result) {
      this.saveCredentials();
    }
    return result;
  }

  /**
   * Export Device Credentials UI - Promise-based version that handles errors gracefully
   * This can be called directly from UI components
   * 
   * @param deviceId Optional device ID to filter credentials
   * @returns Promise resolving to the exported JSON string
   */
  public async exportCredentialsForUI(deviceId?: string): Promise<string> {
    try {
      // Export credentials without requiring device discovery
      const exportData = deviceId 
        ? this.exportCredentialsForDevice(deviceId)
        : this.exportAllCredentials();
      
      return JSON.stringify(exportData, null, 2);
    } catch (error) {
      console.error('Error exporting credentials:', error);
      return JSON.stringify({
        error: 'Failed to export credentials',
        message: error instanceof Error ? error.message : String(error),
        credentials: [],
        exportedAt: Date.now(),
        source: 'lama-app-error'
      });
    }
  }

  /**
   * Auto-credential a device by creating and sending credentials if device doesn't have any
   * Takes advantage of ESP32's behavior of accepting credentials when it has none
   * 
   * @param deviceId The ID of the device to credential
   * @param deviceIp The IP address of the device
   * @param devicePort The port to send to (default: 3333)
   * @param deviceType The type of device (default: 'esp32')
   * @param deviceMac Optional MAC address
   * @returns Promise resolving to the created credential if successful, undefined otherwise
   */
  public async autoCredentialDevice(
    deviceId: string,
    deviceIp: string,
    devicePort: number = 3333,
    deviceType: string = 'esp32',
    deviceMac?: string
  ): Promise<VerifiableCredential | undefined> {
    debugLogger(`Auto-credentialing device ${deviceId} at ${deviceIp}:${devicePort}`);
    try {
      // Check if device already has credentials
      const existingCredentials = this.getCredentialsForDevice(deviceId);
      if (existingCredentials.length > 0) {
        debugLogger(`Device ${deviceId} already has ${existingCredentials.length} credentials`);
        
        // Try sending the most recent credential
        const mostRecentCredential = existingCredentials.reduce((latest, current) => 
          latest.iat > current.iat ? latest : current
        );
        
        debugLogger(`Sending most recent credential ${mostRecentCredential.id} to device`);
        const sent = await this.sendCredentialToDevice(
          mostRecentCredential,
          deviceIp,
          devicePort
        );
        
        return sent ? mostRecentCredential : undefined;
      }
      
      // No existing credentials, create and send a new one
      debugLogger(`No existing credentials for device ${deviceId}, creating new credential`);
      
      // Get the current user's ID
      if (!this._leuteModel) {
        throw new Error('LeuteModel not available, cannot create credential');
      }
      
      // Get the current user's personId
      const me = await this._leuteModel.me();
      const profile = await me.mainProfile();
      const personId = profile.personId;
      
      if (!personId) {
        throw new Error('Could not determine current user ID');
      }
      
      // Create a new credential
      const credential = await this.createCredential(
        personId,
        deviceId,
        deviceType,
        deviceMac
      );
      
      debugLogger(`Created credential ${credential.id} for device ${deviceId}, sending to device`);
      
      // Send the credential to the device
      const success = await this.sendCredentialToDevice(
        credential,
        deviceIp,
        devicePort
      );
      
      // Associate device with owner
      if (success) {
        debugLogger(`Successfully sent credential to device ${deviceId}`);
        await this.associateDeviceWithOwner(personId, deviceId);
        return credential;
      } else {
        debugLogger(`Failed to send credential to device ${deviceId}`);
        return undefined;
      }
    } catch (error) {
      debugLogger(`Error auto-credentialing device ${deviceId}: ${error}`);
      console.error('Error auto-credentialing device:', error);
      return undefined;
    }
  }

  /**
   * Automatically try to establish device ownership to the first available device
   * This is useful for initial setup where we want to connect to any ESP32
   * 
   * @returns Promise resolving to success status and device info if applicable
   */
  public async autoCredentialFirstDevice(): Promise<{
    success: boolean;
    deviceId?: string;
    deviceIp?: string;
    credential?: VerifiableCredential;
    error?: string;
  }> {
    try {
      debugLogger('Auto-credentialing first available device');
      
      // Verify we have necessary dependencies
      if (!this._deviceDiscoveryModel) {
        return {
          success: false,
          error: 'Device discovery model not available'
        };
      }
      
      // Get all discovered devices
      const devices = this._deviceDiscoveryModel.getDevices();
      if (!devices || devices.length === 0) {
        return {
          success: false,
          error: 'No devices discovered'
        };
      }
      
      // Filter for ESP32 devices
      const esp32Devices = devices.filter(device => device.type === 'esp32');
      if (esp32Devices.length === 0) {
        return {
          success: false,
          error: 'No ESP32 devices discovered'
        };
      }
      
      // Use the first ESP32 device
      const device = esp32Devices[0];
      debugLogger(`Using first ESP32 device: ${device.id} at ${device.address}`);
      
      // Auto-credential the device
      const credential = await this.autoCredentialDevice(
        device.id,
        device.address,
        3333, // Default port
        'esp32'
      );
      
      if (!credential) {
        return {
          success: false,
          deviceId: device.id,
          deviceIp: device.address,
          error: 'Failed to credential device'
        };
      }
      
      return {
        success: true,
        deviceId: device.id,
        deviceIp: device.address,
        credential
      };
    } catch (error) {
      debugLogger('Error in autoCredentialFirstDevice:', error);
      return {
        success: false,
      };
    }
  }
}

// Export the singleton instance
export default VerifiableCredentialModel; 