import { useOne } from './OneProvider';
import { Model } from '@src/models/Model';

/**
 * Hook to access instance state, using authenticator's state machine directly
 */
export function useInstance() {
  const { model, authenticator } = useOne();
  const authState = authenticator.authState.currentState;

  return {
    instance: model,
    authState,
    isAuthenticated: authState === 'logged_in'
  };
} 