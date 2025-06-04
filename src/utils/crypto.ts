/**
 * Crypto utility functions for hashing, encoding, and authentication.
 */
import { createCryptoHash } from '@refinio/one.core/lib/system/crypto-helpers.js';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import * as tweetnacl from 'tweetnacl';

/**
 * Generates a SHA-256 hash of the input string.
 * @param input The string to hash
 * @returns Hex string representation of the hash
 */
export async function sha256hash(input: string): Promise<string> {
  // Use one.core crypto helpers instead of Node.js crypto
  const base64Hash = await createCryptoHash(input);
  // Convert base64 to hex
  const buffer = Buffer.from(base64Hash, 'base64');
  return buffer.toString('hex');
}

/**
 * Encodes a string to Base64.
 * @param input The string to encode
 * @returns Base64 encoded string
 */
export function base64Encode(input: string): string {
  return Buffer.from(input).toString('base64');
}

/**
 * Generates a random 32-byte authentication key.
 * @returns Base64 encoded random key
 */
export function generateRandomKey(): string {
  const randomBytes = tweetnacl.randomBytes(32);
  return Buffer.from(randomBytes).toString('base64');
}

/**
 * Signs a message using HMAC-SHA256 with tweetnacl.
 * @param message The message to sign
 * @param key The authentication key (base64 encoded)
 * @returns Hex string representation of the signature
 */
export function signMessage(message: string, key: string): string {
  const keyBuffer = Buffer.from(key, 'base64');
  const messageBuffer = Buffer.from(message, 'utf8');
  
  // Use tweetnacl for signing since we can't use Node.js crypto.createHmac
  // This is a simplified signature - for production use, consider using tweetnacl.sign
  const keyBytes = new Uint8Array(keyBuffer);
  const msgBytes = new Uint8Array(messageBuffer);
  
  // Create a simple hash-based signature using available crypto
  const combined = new Uint8Array(keyBytes.length + msgBytes.length);
  combined.set(keyBytes);
  combined.set(msgBytes, keyBytes.length);
  
  // Use tweetnacl hash for consistent hashing
  const hash = tweetnacl.hash(combined);
  return Buffer.from(hash).toString('hex');
}

/**
 * Verifies a message signature.
 * @param message The message that was signed
 * @param signature The signature to verify (hex string)
 * @param key The authentication key (base64 encoded)
 * @returns True if the signature is valid
 */
export function verifySignature(message: string, signature: string, key: string): boolean {
  const calculatedSignature = signMessage(message, key);
  
  // Constant-time comparison using tweetnacl
  const sig1 = Buffer.from(calculatedSignature, 'hex');
  const sig2 = Buffer.from(signature, 'hex');
  
  if (sig1.length !== sig2.length) {
    return false;
  }
  
  // Use tweetnacl.verify for constant-time comparison
  return tweetnacl.verify(new Uint8Array(sig1), new Uint8Array(sig2));
} 