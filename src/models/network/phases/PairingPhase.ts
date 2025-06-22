/**
 * PairingPhase - Handle incoming pairing requests from other devices
 * 
 * Phase 3: Listen for communication_request messages and emit pairing events
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseResult, PhaseContext } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

export interface PairingRequest {
  sourcePublicKey: string;
  targetPublicKey: string;
  connectionId: string;
}

export class PairingPhase extends ConnectionPhase {
  protected readonly phaseType = 'pairing' as const;
  protected readonly defaultTimeoutMs = 30000; // 30 seconds - longer for user interaction
  protected readonly maxRetries = 0; // Pairing doesn't retry, it's event-driven

  public readonly onPairingRequest = new OEvent<(request: PairingRequest) => void>();

  private pairingRequestReceived = false;
  private lastPairingRequest: PairingRequest | null = null;

  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[PairingPhase] 📋 Starting pairing request listener...');

    // Validate required context
    const validationError = this.validateContext(context, [
      'connectionId', 
      'myPublicKey'
    ]);
    if (validationError) {
      return { success: false, error: validationError };
    }

    try {
      console.log('[PairingPhase] 👂 Listening for incoming pairing requests...');
      console.log('[PairingPhase] 🔍 My public key:', context.myPublicKey.slice(0, 16) + '...');

      // This phase is event-driven and runs continuously
      // It doesn't "complete" in the traditional sense, but rather handles events
      
      return {
        success: true,
        data: {
          listening: true,
          publicKey: context.myPublicKey
        },
        nextPhase: 'handover' // Will transition when pairing request is received
      };

    } catch (error) {
      const phaseError = this.createPhaseError(
        'PAIRING_SETUP_FAILED',
        `Failed to setup pairing listener: ${error instanceof Error ? error.message : String(error)}`,
        error,
        true
      );

      return { success: false, error: phaseError };
    }
  }

  /**
   * Handle incoming message (to be called by CommServerManager)
   */
  public handleMessage(message: any, context: PhaseContext): boolean {
    if (message.command === 'communication_request') {
      console.log('[PairingPhase] 📞 Received communication_request:', {
        sourcePublicKey: message.sourcePublicKey?.slice(0, 16) + '...',
        targetPublicKey: message.targetPublicKey?.slice(0, 16) + '...'
      });

      // Validate the pairing request
      if (!this.validatePairingRequest(message, context)) {
        return false;
      }

      const pairingRequest: PairingRequest = {
        sourcePublicKey: message.sourcePublicKey,
        targetPublicKey: message.targetPublicKey,
        connectionId: context.connectionId
      };

      this.lastPairingRequest = pairingRequest;
      this.pairingRequestReceived = true;

      console.log('[PairingPhase] ✅ Valid pairing request received, emitting event');
      this.onPairingRequest.emit(pairingRequest);

      return true;
    }

    return false;
  }

  /**
   * Validate incoming pairing request
   */
  private validatePairingRequest(message: any, context: PhaseContext): boolean {
    // Check required fields
    if (!message.sourcePublicKey || !message.targetPublicKey) {
      console.error('[PairingPhase] ❌ Invalid pairing request: missing public keys');
      return false;
    }

    // Check if the target public key matches ours
    if (message.targetPublicKey !== context.myPublicKey) {
      console.error('[PairingPhase] ❌ Invalid pairing request: target public key mismatch');
      console.error('[PairingPhase] Expected:', context.myPublicKey.slice(0, 16) + '...');
      console.error('[PairingPhase] Received:', message.targetPublicKey?.slice(0, 16) + '...');
      return false;
    }

    // Check that source and target are different
    if (message.sourcePublicKey === message.targetPublicKey) {
      console.error('[PairingPhase] ❌ Invalid pairing request: source and target are the same');
      return false;
    }

    return true;
  }

  /**
   * Get the last received pairing request
   */
  public getLastPairingRequest(): PairingRequest | null {
    return this.lastPairingRequest;
  }

  /**
   * Check if a pairing request has been received
   */
  public hasPairingRequest(): boolean {
    return this.pairingRequestReceived;
  }

  /**
   * Reset pairing state (for testing or cleanup)
   */
  public reset(): void {
    this.pairingRequestReceived = false;
    this.lastPairingRequest = null;
  }
} 