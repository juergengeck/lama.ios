import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';

/**
 * Device object in the ONE architecture.
 * 
 * This is a versioned ONE object for device state.
 * It references an Instance object through the instance field.
 */
export interface Device {
  // Standard ONE object type field
  $type$: 'Device';
  
  // Reference to Instance object's ID hash - this is the isID field
  instance: SHA256IdHash<Instance>;
  
  // Original device ID (from discovery) for reference
  deviceId: string;
  
  // Device type classification
  deviceType: string;
  
  // Network information
  address: string;
  port: number;
  
  // Device capabilities as an array of capability strings
  capabilities: string[];
  
  // Hardware identifiers
  macAddress?: string;
  serialNumber?: string;
  
  // Credential reference
  credentialId?: string;
  
  // Status flags
  hasValidCredential: boolean;
  firmwareVersion?: string;
  
  // Timestamps
  firstSeen: number;
  lastSeen: number;
  
  // Additional metadata as a JSON string
  metadata?: string;
}

/**
 * Device Settings in the ONE architecture.
 * 
 * This is a versioned ONE object for storing device configuration.
 * The 'forDevice' field serves as the isID field, storing the idHash of 
 * the Device this settings object belongs to.
 */
export interface DeviceSettings {
  // Standard ONE object type field
  $type$: 'DeviceSettings';
  
  // Reference to device ID hash - this is the isID field
  forDevice: SHA256IdHash<Device>;
  
  // Original device ID for convenience (not used for idHash calculation)
  deviceId: string;
  
  // User-defined name/nickname for the device
  displayName: string;
  
  // Connection state
  isConnected: boolean;
  autoConnect: boolean;
  
  // User preferences
  icon?: string;
  color?: string;
  group?: string;
  
  // Device configuration options
  notifications: boolean;
  autoUpdate: boolean;
  permissions: string[];
  customFields?: Record<string, string>;
  
  // User note about this device
  note?: string;
  
  // Last modified timestamp
  lastModified: number;
  
  // Who modified these settings
  modifiedBy?: SHA256IdHash<Person>;
}

/**
 * DeviceCredential in the ONE architecture.
 * 
 * Represents a verifiable credential for device ownership.
 * The 'id' field serves as the isID field.
 */
export interface DeviceCredential {
  // Standard ONE object type field
  $type$: 'DeviceCredential';
  
  // Unique credential ID - this is the isID field
  id: string;
  
  // Credential issuance information
  issuer: string;
  issuedAt: number;
  expiresAt: number;
  
  // Target device information
  deviceId: string;
  deviceType: string;
  
  // Owner information
  ownerId: SHA256IdHash<Person>;
  
  // Credential data
  type: string;  // "ownership", "access", etc.
  permissions: string;  // Comma-separated list of permissions
  
  // Cryptographic proof
  proof: string;
  
  // Verification status
  revoked: boolean;
}

/**
 * Result of a device registration operation.
 */
export interface DeviceRegistrationResult {
  success: boolean;
  deviceId?: string;
  credential?: DeviceCredential;
  error?: string;
}

/**
 * Device data presentation format
 */
export type DeviceDataFormat = 'json' | 'binary' | 'text';

/**
 * Device data presentation configuration
 */
export interface ESP32DataPresentation {
  $type$: 'ESP32DataPresentation';
  format: DeviceDataFormat;
}

/**
 * Device QUIC configuration
 */
export interface DeviceQuicConfig {
  port?: number;
  host?: string;
  maxDatagramSize?: number;
  discoveryPort?: number;
}

/**
 * Device settings interface for compatibility with old code
 * @deprecated Use DeviceSettings instead
 */
export interface ESP32DeviceSettings {
  id: string;
  name: string;
  enabled: boolean;
  autoConnect: boolean;
  quicConfig: DeviceQuicConfig;
  dataPresentation: ESP32DataPresentation;
  lastConnected?: number;
  personId?: SHA256IdHash<Person>;
}

/**
 * Device settings group interface
 */
export interface DeviceSettingsGroup {
  $type$: 'Settings.device';
  devices: Record<string, ESP32DeviceSettings>;
  discoveryEnabled: boolean;
  discoveryPort: number;
  autoConnect: boolean;
  defaultDataPresentation: ESP32DataPresentation;
}

// Add ONE Core type augmentation
declare module '@OneObjectInterfaces' {
  interface OneVersionedObjectInterfaces {
    Device: Device;
    DeviceSettings: DeviceSettings;
  }
  
  interface OneUnversionedObjectInterfaces {
    DeviceCredential: DeviceCredential;
    ESP32DataPresentation: ESP32DataPresentation;
    DeviceSettingsGroup: DeviceSettingsGroup;
  }
  
  interface OneIdObjectInterfaces {
    // The ID-only interfaces used for idHash generation
    Device: Pick<Device, '$type$' | 'instance'>;
    DeviceSettings: Pick<DeviceSettings, '$type$' | 'forDevice'>;
    DeviceCredential: Pick<DeviceCredential, '$type$' | 'id'>;
  }
} 