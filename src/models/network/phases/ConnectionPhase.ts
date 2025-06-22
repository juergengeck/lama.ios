/**
 * Base ConnectionPhase class
 * 
 * Abstract base class for all connection protocol phases.
 * Provides common functionality like timeout handling, retry logic, and metrics.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { PhaseResult, PhaseError, PhaseContext, ConnectionPhaseType, PhaseMetrics } from './types';

export abstract class ConnectionPhase {
  public readonly onPhaseStart = new OEvent<(phase: ConnectionPhaseType) => void>();
  public readonly onPhaseComplete = new OEvent<(phase: ConnectionPhaseType, result: PhaseResult) => void>();
  public readonly onPhaseError = new OEvent<(phase: ConnectionPhaseType, error: PhaseError) => void>();
  public readonly onPhaseTimeout = new OEvent<(phase: ConnectionPhaseType) => void>();

  protected abstract readonly phaseType: ConnectionPhaseType;
  protected abstract readonly defaultTimeoutMs: number;
  protected abstract readonly maxRetries: number;

  /**
   * Execute the phase with timeout and retry logic
   */
  public async execute(context: PhaseContext): Promise<PhaseResult> {
    const startTime = Date.now();
    this.onPhaseStart.emit(this.phaseType);

    console.log(`[${this.phaseType}Phase] 🚀 Starting phase: ${this.phaseType}`);
    console.log(`[${this.phaseType}Phase] 📋 Context:`, {
      connectionId: context.connectionId,
      timeout: context.timeoutMs || this.defaultTimeoutMs,
      retryCount: context.retryCount,
      maxRetries: context.maxRetries || this.maxRetries
    });

    let lastError: PhaseError | undefined;
    const maxRetries = context.maxRetries || this.maxRetries;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const timeoutMs = context.timeoutMs || this.defaultTimeoutMs;
        const result = await this.executeWithTimeout(context, timeoutMs);
        
        const duration = Date.now() - startTime;
        const metrics: PhaseMetrics = {
          phase: this.phaseType,
          duration,
          success: result.success,
          retryCount: attempt
        };

        if (result.success) {
          console.log(`[${this.phaseType}Phase] ✅ Phase completed successfully in ${duration}ms`);
          this.onPhaseComplete.emit(this.phaseType, result);
          return result;
        } else {
          lastError = result.error;
          if (!lastError?.recoverable || attempt >= maxRetries) {
            break;
          }
          console.log(`[${this.phaseType}Phase] ⚠️ Attempt ${attempt + 1} failed, retrying...`);
          await this.delay(1000 * (attempt + 1)); // Exponential backoff
        }
      } catch (error) {
        lastError = this.createPhaseError(
          'PHASE_EXECUTION_ERROR',
          `Phase execution failed: ${error instanceof Error ? error.message : String(error)}`,
          error,
          false
        );
        
        if (attempt >= maxRetries) {
          break;
        }
        console.log(`[${this.phaseType}Phase] ⚠️ Attempt ${attempt + 1} threw error, retrying...`);
        await this.delay(1000 * (attempt + 1));
      }
    }

    // All retries failed
    const duration = Date.now() - startTime;
    const metrics: PhaseMetrics = {
      phase: this.phaseType,
      duration,
      success: false,
      retryCount: maxRetries,
      errorCode: lastError?.code
    };

    const finalError = lastError || this.createPhaseError(
      'MAX_RETRIES_EXCEEDED',
      `Phase failed after ${maxRetries + 1} attempts`,
      undefined,
      false
    );

    console.error(`[${this.phaseType}Phase] ❌ Phase failed after ${maxRetries + 1} attempts in ${duration}ms`);
    this.onPhaseError.emit(this.phaseType, finalError);

    return {
      success: false,
      error: finalError
    };
  }

  /**
   * Execute the phase with timeout protection
   */
  private async executeWithTimeout(context: PhaseContext, timeoutMs: number): Promise<PhaseResult> {
    return new Promise(async (resolve, reject) => {
      const timeoutId = setTimeout(() => {
        const error = this.createPhaseError(
          'PHASE_TIMEOUT',
          `Phase ${this.phaseType} timed out after ${timeoutMs}ms`,
          undefined,
          true
        );
        this.onPhaseTimeout.emit(this.phaseType);
        resolve({ success: false, error });
      }, timeoutMs);

      try {
        const result = await this.executePhase(context);
        clearTimeout(timeoutId);
        resolve(result);
      } catch (error) {
        clearTimeout(timeoutId);
        reject(error);
      }
    });
  }

  /**
   * Abstract method that each phase must implement
   */
  protected abstract executePhase(context: PhaseContext): Promise<PhaseResult>;

  /**
   * Create a standardized phase error
   */
  protected createPhaseError(
    code: string, 
    message: string, 
    details?: any, 
    recoverable: boolean = false
  ): PhaseError {
    return {
      code,
      message,
      phase: this.phaseType,
      details,
      recoverable
    };
  }

  /**
   * Delay utility for retry logic
   */
  protected delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Validate phase context has required fields
   */
  protected validateContext(context: PhaseContext, requiredFields: string[]): PhaseError | null {
    for (const field of requiredFields) {
      if (!context[field]) {
        return this.createPhaseError(
          'INVALID_CONTEXT',
          `Required field '${field}' missing from phase context`,
          { field, context },
          false
        );
      }
    }
    return null;
  }
} 