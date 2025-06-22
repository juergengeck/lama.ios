/**
 * RegistrationPhase - Handle CommServer registration protocol
 * 
 * Phase 1: Register with CommServer using public key and wait for authentication challenge
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseResult, PhaseContext } from './types';

export class RegistrationPhase extends ConnectionPhase {
  protected readonly phaseType = 'registration' as const;
  protected readonly defaultTimeoutMs = 10000; // 10 seconds
  protected readonly maxRetries = 2;

  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[RegistrationPhase] 📋 Starting CommServer registration...');

    // Validate required context
    const validationError = this.validateContext(context, [
      'connectionId', 
      'myPublicKey', 
      'rawConnection'
    ]);
    if (validationError) {
      return { success: false, error: validationError };
    }

    try {
      // Send registration message to CommServer
      const registrationMessage = {
        command: 'register',
        publicKey: context.myPublicKey,
        listening: true
      };

      console.log('[RegistrationPhase] 📤 Sending registration message:', {
        command: registrationMessage.command,
        publicKey: registrationMessage.publicKey.slice(0, 16) + '...',
        listening: registrationMessage.listening
      });

      // Send registration via raw connection
      await this.sendMessage(context.rawConnection, registrationMessage);

      console.log('[RegistrationPhase] ✅ Registration message sent successfully');

      return {
        success: true,
        data: {
          registrationSent: true,
          publicKey: context.myPublicKey
        },
        nextPhase: 'authentication'
      };

    } catch (error) {
      const phaseError = this.createPhaseError(
        'REGISTRATION_SEND_FAILED',
        `Failed to send registration message: ${error instanceof Error ? error.message : String(error)}`,
        error,
        true // Recoverable - can retry
      );

      return { success: false, error: phaseError };
    }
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