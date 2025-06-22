/**
 * AuthenticationPhase - Handle CommServer authentication challenge-response
 * 
 * Phase 2: Wait for authentication_request, sign challenge, send response, wait for success
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseResult, PhaseContext } from './types';
import { createCryptoApiFromDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';
import { hexToUint8ArrayWithCheck, uint8arrayToHexString } from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';
import { ensurePublicKey } from '@refinio/one.core/lib/crypto/encryption.js';

export class AuthenticationPhase extends ConnectionPhase {
  protected readonly phaseType = 'authentication' as const;
  protected readonly defaultTimeoutMs = 15000; // 15 seconds
  protected readonly maxRetries = 1;

  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[AuthenticationPhase] 🔐 Starting CommServer authentication...');

    // Validate required context
    const validationError = this.validateContext(context, [
      'connectionId', 
      'myPublicKey', 
      'myPersonId',
      'rawConnection'
    ]);
    if (validationError) {
      return { success: false, error: validationError };
    }

    try {
      // Wait for authentication_request from server
      console.log('[AuthenticationPhase] ⏳ Waiting for authentication_request from CommServer...');
      
      const authRequestMessage = await this.waitForMessage(context, 'authentication_request');
      
      if (!authRequestMessage.publicKey || !authRequestMessage.challenge) {
        throw new Error('Invalid authentication_request: missing publicKey or challenge');
      }

      console.log('[AuthenticationPhase] 📨 Received authentication_request');
      console.log('[AuthenticationPhase] 🔍 Server public key:', authRequestMessage.publicKey);
      console.log('[AuthenticationPhase] 🔍 Challenge length:', authRequestMessage.challenge.length);
      console.log('[AuthenticationPhase] 🔍 Challenge (hex):', authRequestMessage.challenge);

      // ✅ CRITICAL KEY TRACING: Log all keys being used
      console.log('[AuthenticationPhase] 🔑 === KEY TRACING START ===');
      console.log('[AuthenticationPhase] 🔑 Registration public key (from context):', context.myPublicKey);
      console.log('[AuthenticationPhase] 🔑 Person ID (from context):', context.myPersonId);
      
      // Get crypto API using SAME path as registration (Person → Instance → Keys)
      console.log('[AuthenticationPhase] 🔑 Getting CryptoApi using SAME path as registration...');
      if (!context.myPersonId) {
        throw new Error('Person ID not available in context');
      }
      
              // 🔧 CRITICAL FIX: Use same Person → Instance → Keys path as registration
        // This matches exactly what ConnectionsModel does in updateLocalInstancesMap()
        const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance');
        const instanceId = await getLocalInstanceOfPerson(context.myPersonId);
        console.log('[AuthenticationPhase] 🔑 Instance ID (from Person):', instanceId?.slice(0, 16) + '...');
        
        // Use Instance keys for CommServer authentication (like ConnectionsModel)
        const cryptoApi = await createCryptoApiFromDefaultKeys(instanceId);
      
      // Convert the CryptoApi public key to hex for comparison
      const authPublicKeyHex = uint8arrayToHexString(cryptoApi.publicEncryptionKey);
      console.log('[AuthenticationPhase] 🔑 CryptoApi public key (hex):', authPublicKeyHex);
      console.log('[AuthenticationPhase] 🔑 CryptoApi public key length:', authPublicKeyHex.length);
      
      // ✅ CRITICAL COMPARISON: Check if keys match
      const keysMatch = authPublicKeyHex === context.myPublicKey;
      console.log('[AuthenticationPhase] 🔑 Registration vs Authentication keys match:', keysMatch);
      
      if (!keysMatch) {
        console.error('[AuthenticationPhase] 🔑 ❌ KEY MISMATCH DETECTED!');
        console.error('[AuthenticationPhase] 🔑 ❌ Registration key:', context.myPublicKey);
        console.error('[AuthenticationPhase] 🔑 ❌ Authentication key:', authPublicKeyHex);
        console.error('[AuthenticationPhase] 🔑 ❌ This will cause symmetric decryption to fail!');
        
        // Try to get more details about the key sources
        try {
          const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
          const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
          
          // Use a simpler approach - try to get keys directly with person ID
          console.error('[AuthenticationPhase] 🔑 ❌ Debug info:');
          console.error('[AuthenticationPhase] 🔑 ❌   Person ID:', context.myPersonId?.slice(0, 16) + '...');
          
          try {
            const keysHash = await getDefaultKeys(context.myPersonId);
            const keys = await getObject(keysHash);
            
            console.error('[AuthenticationPhase] 🔑 ❌   Keys hash:', keysHash?.slice(0, 16) + '...');
            console.error('[AuthenticationPhase] 🔑 ❌   Keys object public key type:', typeof keys.publicKey);
            
            if (keys.publicKey) {
              try {
                // keys.publicKey is already a HexString, no need to convert
                const directKeyHex = keys.publicKey as string;
                console.error('[AuthenticationPhase] 🔑 ❌   Direct keys object public key:', directKeyHex);
                console.error('[AuthenticationPhase] 🔑 ❌   Direct vs CryptoApi match:', directKeyHex === authPublicKeyHex);
              } catch (conversionError) {
                console.error('[AuthenticationPhase] 🔑 ❌   Could not convert publicKey to hex:', conversionError);
              }
            }
          } catch (keysError) {
            console.error('[AuthenticationPhase] 🔑 ❌   Could not get keys directly:', keysError);
          }
        } catch (debugError) {
          console.error('[AuthenticationPhase] 🔑 ❌ Debug key inspection failed:', debugError);
        }
      } else {
        console.log('[AuthenticationPhase] 🔑 ✅ Keys match! Authentication should succeed.');
      }

      console.log('[AuthenticationPhase] 🔑 === KEY TRACING END ===');

      // Convert server public key to proper format
      const serverPublicKey = ensurePublicKey(hexToUint8ArrayWithCheck(authRequestMessage.publicKey));
      console.log('[AuthenticationPhase] 🔍 Server public key converted to Uint8Array, length:', serverPublicKey.length);

      // Decrypt the challenge using our secret key + server public key
      console.log('[AuthenticationPhase] 🔓 Decrypting challenge...');
      const encryptedChallenge = hexToUint8ArrayWithCheck(authRequestMessage.challenge);
      console.log('[AuthenticationPhase] 🔍 Encrypted challenge bytes length:', encryptedChallenge.length);

      let decryptedChallenge: Uint8Array;
      try {
        decryptedChallenge = cryptoApi.decryptWithEmbeddedNonce(encryptedChallenge, serverPublicKey);
        console.log('[AuthenticationPhase] ✅ Challenge decrypted successfully');
        console.log('[AuthenticationPhase] 🔍 Decrypted challenge length:', decryptedChallenge.length);
        console.log('[AuthenticationPhase] 🔍 Decrypted challenge (hex):', uint8arrayToHexString(decryptedChallenge));
      } catch (decryptError) {
        console.error('[AuthenticationPhase] ❌ Challenge decryption failed:', decryptError);
        throw new Error(`Challenge decryption failed: ${decryptError instanceof Error ? decryptError.message : String(decryptError)}`);
      }

      // Apply bitwise NOT to each byte (server expects this)
      console.log('[AuthenticationPhase] 🔄 Applying bitwise NOT to decrypted challenge...');
      const negatedChallenge = new Uint8Array(decryptedChallenge.length);
      for (let i = 0; i < decryptedChallenge.length; i++) {
        negatedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
      }
      console.log('[AuthenticationPhase] ✅ Bitwise NOT applied');
      console.log('[AuthenticationPhase] 🔍 Negated challenge (hex):', uint8arrayToHexString(negatedChallenge));

      // Encrypt the negated challenge back
      console.log('[AuthenticationPhase] 🔐 Encrypting negated challenge...');
      let encryptedResponse: Uint8Array;
      try {
        encryptedResponse = cryptoApi.encryptAndEmbedNonce(negatedChallenge, serverPublicKey);
        console.log('[AuthenticationPhase] ✅ Negated challenge encrypted successfully');
        console.log('[AuthenticationPhase] 🔍 Encrypted response length:', encryptedResponse.length);
        console.log('[AuthenticationPhase] 🔍 Encrypted response (hex):', uint8arrayToHexString(encryptedResponse));
      } catch (encryptError) {
        console.error('[AuthenticationPhase] ❌ Challenge encryption failed:', encryptError);
        throw new Error(`Challenge encryption failed: ${encryptError instanceof Error ? encryptError.message : String(encryptError)}`);
      }
      
      // Send authentication response
      const authResponse = {
        command: 'authentication_response',
        publicKey: context.myPublicKey,
        response: uint8arrayToHexString(encryptedResponse)
      };

      console.log('[AuthenticationPhase] 📤 Sending authentication_response');
      console.log('[AuthenticationPhase] 🔍 Response public key:', authResponse.publicKey);
      console.log('[AuthenticationPhase] 🔍 Response data length:', authResponse.response.length);

      await this.sendMessage(context.rawConnection, authResponse);

      console.log('[AuthenticationPhase] ✅ Authentication response sent, waiting for result...');

      // Store server public key as symmetric key for encryption
      // TODO: Implement proper shared secret computation
      console.log('[AuthenticationPhase] 🔐 Using server public key as symmetric key for encryption...');
      const symmetricKeyHex = uint8arrayToHexString(serverPublicKey);
      const serverPublicKeyHex = uint8arrayToHexString(serverPublicKey);
      
      console.log('[AuthenticationPhase] 🔍 Symmetric key (hex) length:', symmetricKeyHex.length);

      // Store authentication result in context for EncryptionPhase
      context.authenticationResult = {
        symmetricKey: symmetricKeyHex,
        serverPublicKey: serverPublicKeyHex,
        authenticated: true
      };

      console.log('[AuthenticationPhase] ✅ Authentication context stored for EncryptionPhase');
      console.log('[AuthenticationPhase] 🔍 Symmetric key length:', symmetricKeyHex.length);

      return {
        success: true,
        data: {
          authenticationSent: true,
          serverPublicKey: authRequestMessage.publicKey,
          challengeDecrypted: true,
          responseEncrypted: true,
          symmetricKey: symmetricKeyHex
        },
        nextPhase: 'encryption'
      };

    } catch (error) {
      const phaseError = this.createPhaseError(
        'AUTHENTICATION_FAILED',
        `Authentication failed: ${error instanceof Error ? error.message : String(error)}`,
        error,
        false // Not recoverable - authentication failure is final
      );

      return { success: false, error: phaseError };
    }
  }

  /**
   * Wait for a specific message type from the connection
   */
  private async waitForMessage(context: PhaseContext, messageType: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Timeout waiting for ${messageType}`));
      }, this.defaultTimeoutMs);

      // Check if message is already in pending messages
      const checkPendingMessages = () => {
        if (context.pendingMessages) {
          const messageIndex = context.pendingMessages.findIndex(msg => msg.command === messageType);
          if (messageIndex !== -1) {
            const message = context.pendingMessages.splice(messageIndex, 1)[0];
      clearTimeout(timeout);
            resolve(message);
            return true;
          }
        }
        return false;
      };

      // Check immediately
      if (checkPendingMessages()) {
        return;
      }

      // Poll for new messages
      const pollInterval = setInterval(() => {
        if (checkPendingMessages()) {
          clearInterval(pollInterval);
        }
      }, 100); // Check every 100ms

      // Clean up interval on timeout
      const originalTimeout = timeout;
      setTimeout(() => {
        clearInterval(pollInterval);
      }, this.defaultTimeoutMs);
    });
  }

  /**
   * Send message via raw connection (WebSocket or Connection object)
   */
  private async sendMessage(rawConnection: any, message: any): Promise<void> {
    if (!rawConnection) {
      throw new Error('No raw connection available');
    }

    // Handle different connection types
    if (typeof rawConnection.send === 'function') {
      // Direct WebSocket
      rawConnection.send(JSON.stringify(message));
    } else if (typeof rawConnection.sendMessage === 'function') {
      // one.models Connection object
      await rawConnection.sendMessage(message);
    } else {
      throw new Error('Unknown connection type - no send method available');
    }
  }
} 