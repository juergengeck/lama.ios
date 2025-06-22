/**
 * HandoverPhase - Handle P2P connection handover from CommServer
 * 
 * Phase 4: Receive connection handover and prepare for direct P2P communication
 */

import { ConnectionPhase } from './ConnectionPhase';
import type { PhaseResult, PhaseContext } from './types';

export class HandoverPhase extends ConnectionPhase {
  protected readonly phaseType = 'handover' as const;
  protected readonly defaultTimeoutMs = 10000; // 10 seconds
  protected readonly maxRetries = 1;

  protected async executePhase(context: PhaseContext): Promise<PhaseResult> {
    console.log('[HandoverPhase] 📋 Starting P2P connection handover...');

    // Validate required context
    const validationError = this.validateContext(context, [
      'connectionId',
      'remotePublicKey'
    ]);
    if (validationError) {
      return { success: false, error: validationError };
    }

    try {
      console.log('[HandoverPhase] 🔄 Handling connection handover:', {
        connectionId: context.connectionId,
        remotePublicKey: context.remotePublicKey?.slice(0, 16) + '...'
      });

      // Initialize P2P connection state
      const handoverData = {
        connectionId: context.connectionId,
        remotePublicKey: context.remotePublicKey,
        state: 'initial',
        handoverTime: new Date()
      };

      // Store handover data in context for next phases
      context.handoverData = handoverData;

      console.log('[HandoverPhase] ✅ Connection handover complete');

      return {
        success: true,
        data: handoverData,
        nextPhase: 'encryption'
      };

    } catch (error) {
      const phaseError = this.createPhaseError(
        'HANDOVER_FAILED',
        `Connection handover failed: ${error instanceof Error ? error.message : String(error)}`,
        error,
        true
      );

      return { success: false, error: phaseError };
    }
  }
} 