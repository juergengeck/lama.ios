/**
 * Type definitions for protocol phases
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

export type ConnectionPhaseType = 
  | 'connection'
  | 'registration' 
  | 'authentication'
  | 'pairing'
  | 'handover'
  | 'encryption'
  | 'completion';

export interface PhaseResult<T = any> {
  success: boolean;
  data?: T;
  error?: PhaseError;
  nextPhase?: ConnectionPhaseType;
}

export interface PhaseError {
  code: string;
  message: string;
  phase: ConnectionPhaseType;
  details?: any;
  recoverable: boolean;
}

export interface PhaseContext {
  connectionId: string;
  commServerUrl: string;
  myPublicKey: string;
  myPersonId?: SHA256IdHash<Person>;
  commServerPublicKey?: string;
  remotePublicKey?: string;
  remotePersonId?: SHA256IdHash<Person>;
  rawConnection?: any;
  startTime: Date;
  timeoutMs: number;
  retryCount: number;
  maxRetries: number;
  authenticationChallenge?: string;
  authenticationResponse?: string;
  pendingMessages?: any[]; // Messages waiting to be processed by phases
  [key: string]: any; // Allow additional phase-specific data
}

export interface PhaseMetrics {
  phase: ConnectionPhaseType;
  duration: number;
  success: boolean;
  retryCount: number;
  errorCode?: string;
}

export interface ConnectionState {
  currentPhase: ConnectionPhaseType;
  completedPhases: ConnectionPhaseType[];
  context: PhaseContext;
  metrics: PhaseMetrics[];
  isComplete: boolean;
  hasError: boolean;
  lastError?: PhaseError;
  pairingConnectionWrapper?: any; // Connection wrapper for one.models pairing handoff
} 