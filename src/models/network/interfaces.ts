/**
 * Network transport interfaces
 * 
 * This file contains clean interfaces for network transport
 * with proper separation of concerns.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { UdpRemoteInfo } from './UdpModel';

/**
 * QUIC Transport Interface
 * 
 * Core transport layer interface with no discovery functionality
 */
export interface IQuicTransport {
  // Core functionality
  init(options?: QuicTransportOptions): Promise<void>;
  listen(options?: QuicTransportOptions): Promise<void>;
  send(data: any, address: string, port: number): Promise<void>;
  close(): Promise<void>;
  
  // Status methods
  isInitialized(): boolean;
  getInfo(): Promise<{port: number, host: string} | null>;
  
  // Diagnostics
  runDiagnostics(): Promise<string>;
  
  // Datagram service types
  addService(serviceType: number, handler: (data: any, rinfo: UdpRemoteInfo) => void): void;
  removeService(serviceType: number): void;
  clearServices(): void;
  
  // Event handling using OEvent pattern
  on(event: 'ready' | 'close', listener: () => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
  on(event: 'message', listener: (data: Buffer, rinfo: UdpRemoteInfo) => void): this;
  
  // Optional properties (implementation specific)
  readonly socketId?: string | number;
  readonly stats?: TransportStats;
}

/**
 * Transport options for initialization
 */
export interface QuicTransportOptions {
  port?: number;
  host?: string;
  maxDatagramSize?: number;
  deviceId?: string;
}

/**
 * Transport statistics
 */
export interface TransportStats {
  packetsReceived: number;
  packetsSent: number;
  bytesReceived: number;
  bytesSent: number;
  errors: number;
}

/**
 * Discovery Protocol Interface
 * 
 * Separate from transport layer - handles device discovery
 */
export interface IDiscoveryProtocol {
  // Core functionality
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  
  // Device management
  getDevices(): Device[];
  getDevice(deviceId: string): Device | undefined;
  
  // Events
  readonly onDeviceDiscovered: EventEmitterLike;
  readonly onDeviceUpdated: EventEmitterLike;
  readonly onDeviceLost: EventEmitterLike;
}

/**
 * Basic device information
 */
export interface Device {
  id: string;
  name: string;
  type: string;
  address: string;
  port: number;
  lastSeen: number;
  capabilities: string[];
  hasValidCredential?: boolean;
  owner?: string; // Person ID of the device owner
}

/**
 * Discovery message format
 */
export interface DiscoveryMessage {
  type: 'discovery_request' | 'discovery_response';
  deviceId: string;
  deviceName: string;
  deviceType: string;
  capabilities: string[];
  version: string;
  timestamp: number;
  localIPs?: string[];
}

/**
 * Verifiable Credential (VC) related interfaces
 */

/**
 * Structure for the 'proof' component of a Verifiable Credential.
 */
export interface VCProof {
  type: string;          // Signature suite used (e.g., "Ed25519Signature2020", "R1Signature2024")
  proofPurpose: string;  // e.g., "assertionMethod", "authentication"
  verificationMethod: string; // URI identifying the issuer's public key (e.g., did:one:person:<issuerPersonId>#keys-1)
  proofValue: string;      // The digital signature (e.g., Base64URL encoded)
}

/**
 * Structure for the 'credentialSubject' component of a DeviceIdentityCredential.
 */
export interface DeviceIdentityCredentialSubject {
  id: string;             // The unique Device ID (ideally a Person ID representing the device)
  publicKeyHex: string;   // Primary public signing key of the subject device (hex-encoded Ed25519)
  type?: string;            // e.g., "LamaDeviceApp", "LamaHardwarePeripheral"
  capabilities?: string[];  // Optional: List of capabilities asserted for this device
}

/**
 * DeviceIdentityCredential Recipe
 *
 * Represents an attestation about a device's identity and its primary authentication public key.
 * This will be stored as a ONE Object.
 */
export interface DeviceIdentityCredential {
  // Standard ONE Object fields
  $type$: 'DeviceIdentityCredential';
  id: string; // SHA256Hash<DeviceIdentityCredential> - Hash of the canonicalized content (excluding proof)
  owner: string; // SHA256IdHash<Person> - Typically the issuer
  controller?: string; // SHA256IdHash<Person> - Optional: Manages this VC, may be same as owner or subject

  credentialSubject: DeviceIdentityCredentialSubject;
  
  issuer: string; // SHA256IdHash<Person> - Issuer of the VC (MUST match owner for ONE object consistency)
  issuanceDate: string; // ISO 8601 timestamp (e.g., YYYY-MM-DDTHH:mm:ssZ)
  expirationDate?: string; // ISO 8601 timestamp (Optional)

  proof: VCProof; // The cryptographic proof/signature
}

/**
 * Service Types for QuicTransport
 * Prefixed with a byte in messages to route to the correct handler.
 */
export enum NetworkServiceType {
  DISCOVERY_SERVICE = 1,      // For DiscoveryProtocol messages
  CREDENTIAL_SERVICE = 2,     // For CredentialVerifier messages (challenge-response)
  VC_EXCHANGE_SERVICE = 3,    // For Verifiable Credential exchange
  // Add other general data service types as needed
}

/**
 * Message structure for requesting a VC.
 * App (verifier) sends to ESP32 (holder).
 */
export interface VCRequestMessage {
  type: 'request_vc';
  nonce?: string; // Optional: for request-response matching if needed
}

/**
 * Message structure for presenting a VC.
 * ESP32 (holder) sends to App (verifier).
 */
export interface VCPresentationMessage {
  type: 'present_vc';
  vc: DeviceIdentityCredential; // The VC object itself
  // Alternatively, vc could be a JSON string: vcJson: string;
}

/**
 * EventEmitter interface for type compatibility
 */
export interface EventEmitterLike {
  emit(event: string, ...args: any[]): boolean;
  on(event: string, listener: Function): this;
  addListener(event: string, listener: Function): this;
  once(event: string, listener: Function): this;
  removeListener(event: string, listener: Function): this;
  removeAllListeners(event?: string): this;
} 

export interface UdpBindOptions {
  address?: string;
  port: number;
}