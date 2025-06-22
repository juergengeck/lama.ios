/**
 * EncryptionPhase - Handle post-authentication encryption setup
 * 
 * For CommServer connections, this phase:
 * 1. Derives a shared symmetric key from the authentication exchange
 * 2. Sets up encryption/decryption for subsequent WebSocket messages
 * 3. Enables the connection to handle encrypted communication
 * 
 * The CYENC-SYMDEC error indicates CommServer switches to encrypted mode
 * after authentication, so we need to be ready to decrypt incoming messages.
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseContext, PhaseResult } from './types';
import { createCryptoApiFromDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';
import { hexToUint8ArrayWithCheck, uint8arrayToHexString } from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';

export class EncryptionPhase extends ConnectionPhase {
  
  protected readonly phaseType = 'encryption' as const;
  protected readonly defaultTimeoutMs = 5000; // 5 seconds
  protected readonly maxRetries = 1; // Encryption setup shouldn't be retried

  /**
   * Execute the encryption phase
   * For CommServer protocol, this is typically a no-op as encryption
   * is handled at the WebSocket/TLS level
   */
  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[EncryptionPhase] 📋 Setting up post-authentication encryption...');
    
    let symmetricKey: string | undefined;
    
    // Check for authentication result in context
    if (context.authenticationResult && context.authenticationResult.authenticated) {
      console.log('[EncryptionPhase] ✅ Authentication context found');
      symmetricKey = context.authenticationResult.symmetricKey;
      console.log('[EncryptionPhase] 🔍 Symmetric key available:', !!symmetricKey);
      console.log('[EncryptionPhase] 🔍 Key preview:', symmetricKey?.slice(0, 16) + '...');
      
      // Enable encryption mode on the NetworkPlugin
      if (context.networkPlugin && typeof context.networkPlugin.enableEncryption === 'function' && symmetricKey) {
        console.log('[EncryptionPhase] 🔐 Enabling encryption mode on NetworkPlugin...');
        
        // Convert hex string to Uint8Array (React Native compatible)
        const keyBytes = new Uint8Array(symmetricKey.length / 2);
        for (let i = 0; i < symmetricKey.length; i += 2) {
          keyBytes[i / 2] = parseInt(symmetricKey.substr(i, 2), 16);
        }
        console.log('[EncryptionPhase] 🔍 Converted key bytes length:', keyBytes.length);
        
        context.networkPlugin.enableEncryption(keyBytes);
        console.log('[EncryptionPhase] ✅ Encryption mode enabled on NetworkPlugin');
      } else {
        console.warn('[EncryptionPhase] ⚠️ NetworkPlugin does not support enableEncryption() - may need manual implementation');
      }
    } else {
      console.log('[EncryptionPhase] ⚠️ No authentication context found, treating as no-encryption connection');
    }

    return {
      success: true,
      data: {
        message: 'Encryption phase completed successfully',
        encryptionEnabled: !!symmetricKey,
        keyLength: symmetricKey?.length || 0
      }
    };
  }

  /**
   * Handle incoming messages during encryption phase
   * This phase doesn't expect specific messages, but may receive early encrypted messages
   */
  public async handleMessage(message: any, context: PhaseContext): Promise<boolean> {
    console.log('[EncryptionPhase] 📥 Received message during encryption setup:', message.command || 'unknown');
    
    // Handle keep-alive messages gracefully
    if (message.command === 'keep_alive' || message.command === 'ping') {
      console.log('[EncryptionPhase] 💓 Received keep-alive message - acknowledging');
      return true; // Message handled
    }
    
    // If we receive an authentication_success message here, it might be encrypted
    if (message.command === 'authentication_success') {
      console.log('[EncryptionPhase] ✅ Received authentication_success - encryption setup successful');
      return true; // Message handled
    }
    
    // Let other messages pass through
    return false;
  }

  /**
   * Cleanup encryption resources
   */
  public async cleanup(): Promise<void> {
    console.log('[EncryptionPhase] 🧹 Cleaning up encryption phase resources');
    // No specific cleanup needed for transport-level encryption
  }
} 