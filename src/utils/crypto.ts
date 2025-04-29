/**
 * Crypto utility functions for hashing, encoding, and authentication.
 */
import * as crypto from 'crypto';

/**
 * Generates a SHA-256 hash of the input string.
 * @param input The string to hash
 * @returns Hex string representation of the hash
 */
export function sha256hash(input: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(input);
  return hash.digest('hex');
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
  const randomBytes = crypto.randomBytes(32);
  return randomBytes.toString('base64');
}

/**
 * Signs a message using HMAC-SHA256.
 * @param message The message to sign
 * @param key The authentication key (base64 encoded)
 * @returns Hex string representation of the signature
 */
export function signMessage(message: string, key: string): string {
  const keyBuffer = Buffer.from(key, 'base64');
  const hmac = crypto.createHmac('sha256', keyBuffer);
  hmac.update(message);
  return hmac.digest('hex');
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
  return crypto.timingSafeEqual(
    Buffer.from(calculatedSignature, 'hex'),
    Buffer.from(signature, 'hex')
  );
} 