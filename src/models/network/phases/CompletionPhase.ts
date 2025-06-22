/**
 * CompletionPhase - Finalize the connection and clean up
 * 
 * Phase 6: Send/receive final confirmation, add peer to contacts, emit success events
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseResult, PhaseContext } from './types';

export class CompletionPhase extends ConnectionPhase {
  protected readonly phaseType = 'completion' as const;
  protected readonly defaultTimeoutMs = 10000; // 10 seconds
  protected readonly maxRetries = 1;

  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[CompletionPhase] 📋 Starting connection completion...');

    // Validate required context
    const validationError = this.validateContext(context, [
      'connectionId',
      'remotePublicKey'
    ]);
    if (validationError) {
      return { success: false, error: validationError };
    }

    try {
      console.log('[CompletionPhase] 🎯 Finalizing connection:', {
        connectionId: context.connectionId,
        remotePublicKey: context.remotePublicKey?.slice(0, 16) + '...'
      });

      // Send/receive final pairing confirmation
      const confirmationResult = await this.handlePairingConfirmation(context);
      if (!confirmationResult.success) {
        return confirmationResult;
      }

      // Add peer to contacts (if applicable)
      const contactResult = await this.addPeerToContacts(context);
      if (!contactResult.success) {
        console.warn('[CompletionPhase] ⚠️ Failed to add peer to contacts, but connection is still valid');
      }

      // Update connection state to 'pairing_complete'
      context.connectionState = 'pairing_complete';

      // Clean up temporary pairing state
      this.cleanupPairingState(context);

      console.log('[CompletionPhase] ✅ Connection completion successful');

      return {
        success: true,
        data: {
          connectionId: context.connectionId,
          remotePublicKey: context.remotePublicKey,
          completedAt: new Date(),
          state: 'pairing_complete'
        }
      };

    } catch (error) {
      const phaseError = this.createPhaseError(
        'COMPLETION_FAILED',
        `Connection completion failed: ${error instanceof Error ? error.message : String(error)}`,
        error,
        true
      );

      return { success: false, error: phaseError };
    }
  }

  /**
   * Handle final pairing confirmation exchange
   */
  private async handlePairingConfirmation(context: PhaseContext): Promise<PhaseResult> {
    console.log('[CompletionPhase] 🤝 Handling pairing confirmation...');

    try {
      // Send pairing confirmation
      const confirmationMessage = {
        command: 'pairing_confirmation',
        connectionId: context.connectionId,
        timestamp: Date.now()
      };

      await this.sendMessage(context.rawConnection, confirmationMessage);
      console.log('[CompletionPhase] 📤 Pairing confirmation sent');

      // Wait for confirmation response (optional)
      // In many cases, the connection is considered complete after one-way confirmation
      
      return { success: true };

    } catch (error) {
      return {
        success: false,
        error: this.createPhaseError(
          'CONFIRMATION_FAILED',
          `Pairing confirmation failed: ${error instanceof Error ? error.message : String(error)}`,
          error,
          true
        )
      };
    }
  }

  /**
   * Add peer to contacts (if contact system is available)
   */
  private async addPeerToContacts(context: PhaseContext): Promise<PhaseResult> {
    console.log('[CompletionPhase] 👥 Adding peer to contacts...');

    try {
      // This would integrate with the contact system in real implementation
      // For now, just log the action
      console.log('[CompletionPhase] 📝 Peer contact data:', {
        remotePublicKey: context.remotePublicKey?.slice(0, 16) + '...',
        remotePersonId: context.remotePersonId
      });

      // In real implementation, this would:
      // 1. Create Someone object for the peer
      // 2. Add identity information
      // 3. Add to LeuteModel contacts
      // 4. Emit pairing success events

      console.log('[CompletionPhase] ✅ Peer added to contacts (simulated)');
      
      return { success: true };

    } catch (error) {
      return {
        success: false,
        error: this.createPhaseError(
          'ADD_CONTACT_FAILED',
          `Failed to add peer to contacts: ${error instanceof Error ? error.message : String(error)}`,
          error,
          false // Not critical for connection success
        )
      };
    }
  }

  /**
   * Clean up temporary pairing state
   */
  private cleanupPairingState(context: PhaseContext): void {
    console.log('[CompletionPhase] 🧹 Cleaning up temporary pairing state...');

    // Remove temporary data from context
    delete context.handoverData;
    delete context.tempKeypair;
    
    // Clear any temporary timers or listeners
    // This would be more comprehensive in real implementation
    
    console.log('[CompletionPhase] ✅ Pairing state cleanup complete');
  }

  /**
   * Send message via raw connection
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