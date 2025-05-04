import { useOne } from './OneProvider';
import type { Model } from '@refinio/one.models/lib/models/Model.js';

/**
 * Hook to access instance state, using authenticator's state machine directly
 */
export function useInstance() {
  const { model, authenticator } = useOne();
  console.log(`[useInstance] model defined: ${!!model}, authState: ${authenticator?.authState?.currentState}`);
  const authState = authenticator.authState.currentState;

  return {
    instance: model,
    authState,
    isAuthenticated: authState === 'logged_in'
  };
} 