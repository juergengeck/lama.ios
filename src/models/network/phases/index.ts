/**
 * Protocol Phase Entities
 * 
 * Functional entities for each phase of the connection protocol.
 * Each phase has clear entry/exit criteria and dedicated error handling.
 */

export { ConnectionPhase } from './ConnectionPhase';
export { RegistrationPhase } from './RegistrationPhase';
export { AuthenticationPhase } from './AuthenticationPhase';
export { PairingPhase } from './PairingPhase';
export { HandoverPhase } from './HandoverPhase';
export { EncryptionPhase } from './EncryptionPhase';
export { CompletionPhase } from './CompletionPhase';

export type { 
  PhaseResult, 
  PhaseError, 
  PhaseContext,
  ConnectionPhaseType
} from './types'; 