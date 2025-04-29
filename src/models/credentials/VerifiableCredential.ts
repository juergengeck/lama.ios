/**
 * Interface representing a verifiable credential for device ownership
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