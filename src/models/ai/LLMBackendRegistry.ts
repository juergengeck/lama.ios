/**
 * LLMBackendRegistry - Registry for managing multiple LLM backends
 *
 * Allows the app to register and switch between different LLM backends:
 * - llama.rn (cross-platform)
 * - MLX (iOS only)
 * - External APIs (future)
 *
 * Handles initialization, lifecycle, and backend switching.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { LLMBackend, LLMBackendMetadata } from './LLMBackend';

export type BackendId = string;

export interface BackendRegistration {
  id: BackendId;
  backend: LLMBackend;
  metadata: LLMBackendMetadata;
}

export class LLMBackendRegistry {
  private backends = new Map<BackendId, BackendRegistration>();
  private activeBackendId: BackendId | null = null;

  // Events
  public readonly onBackendChanged = new OEvent<(
    backendId: BackendId,
    backend: LLMBackend
  ) => void>();

  constructor() {
    console.log('[LLMBackendRegistry] Created');
  }

  /**
   * Register a new backend
   */
  registerBackend(
    id: BackendId,
    backend: LLMBackend,
    metadata: LLMBackendMetadata
  ): void {
    if (this.backends.has(id)) {
      console.warn(`[LLMBackendRegistry] Backend already registered: ${id}`);
      return;
    }

    console.log(`[LLMBackendRegistry] Registering backend: ${id}`, metadata);

    this.backends.set(id, {
      id,
      backend,
      metadata
    });

    // If this is the first backend, set it as active
    if (!this.activeBackendId) {
      this.activeBackendId = id;
      console.log(`[LLMBackendRegistry] Set first backend as active: ${id}`);
    }
  }

  /**
   * Unregister a backend
   */
  async unregisterBackend(id: BackendId): Promise<void> {
    const registration = this.backends.get(id);
    if (!registration) {
      console.warn(`[LLMBackendRegistry] Backend not found: ${id}`);
      return;
    }

    console.log(`[LLMBackendRegistry] Unregistering backend: ${id}`);

    // Cleanup the backend
    if (registration.backend.isInitialized) {
      await registration.backend.cleanup();
    }

    this.backends.delete(id);

    // If this was the active backend, switch to another one
    if (this.activeBackendId === id) {
      const remaining = Array.from(this.backends.keys());
      if (remaining.length > 0) {
        await this.setActiveBackend(remaining[0]);
      } else {
        this.activeBackendId = null;
      }
    }
  }

  /**
   * Set the active backend
   */
  async setActiveBackend(id: BackendId): Promise<void> {
    const registration = this.backends.get(id);
    if (!registration) {
      throw new Error(`Backend not found: ${id}`);
    }

    console.log(`[LLMBackendRegistry] Switching to backend: ${id}`);

    // Initialize if needed
    if (!registration.backend.isInitialized) {
      console.log(`[LLMBackendRegistry] Initializing backend: ${id}`);
      await registration.backend.init();
    }

    // Update active backend
    const previousId = this.activeBackendId;
    this.activeBackendId = id;

    console.log(`[LLMBackendRegistry] Backend switched: ${previousId} -> ${id}`);

    // Emit event
    this.onBackendChanged.emit(id, registration.backend);
  }

  /**
   * Get the active backend
   */
  getActiveBackend(): LLMBackend {
    if (!this.activeBackendId) {
      throw new Error('No active backend set');
    }

    const registration = this.backends.get(this.activeBackendId);
    if (!registration) {
      throw new Error(`Active backend not found: ${this.activeBackendId}`);
    }

    return registration.backend;
  }

  /**
   * Get the active backend ID
   */
  getActiveBackendId(): BackendId | null {
    return this.activeBackendId;
  }

  /**
   * Get a specific backend by ID
   */
  getBackend(id: BackendId): LLMBackend | undefined {
    return this.backends.get(id)?.backend;
  }

  /**
   * Get all registered backends
   */
  getAllBackends(): BackendRegistration[] {
    return Array.from(this.backends.values());
  }

  /**
   * Get backend metadata
   */
  getBackendMetadata(id: BackendId): LLMBackendMetadata | undefined {
    return this.backends.get(id)?.metadata;
  }

  /**
   * Check if a backend is registered
   */
  hasBackend(id: BackendId): boolean {
    return this.backends.has(id);
  }

  /**
   * Get count of registered backends
   */
  getBackendCount(): number {
    return this.backends.size;
  }

  /**
   * Cleanup all backends
   */
  async cleanup(): Promise<void> {
    console.log('[LLMBackendRegistry] Cleaning up all backends...');

    for (const [id, registration] of this.backends.entries()) {
      try {
        if (registration.backend.isInitialized) {
          console.log(`[LLMBackendRegistry] Cleaning up backend: ${id}`);
          await registration.backend.cleanup();
        }
      } catch (error) {
        console.error(`[LLMBackendRegistry] Error cleaning up backend ${id}:`, error);
      }
    }

    this.backends.clear();
    this.activeBackendId = null;

    console.log('[LLMBackendRegistry] Cleanup complete');
  }

  /**
   * Get debug information
   */
  debugState(): any {
    return {
      activeBackend: this.activeBackendId,
      backends: Array.from(this.backends.entries()).map(([id, reg]) => ({
        id,
        initialized: reg.backend.isInitialized,
        metadata: reg.metadata
      }))
    };
  }
}
