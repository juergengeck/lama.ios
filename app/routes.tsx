import { Redirect } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';

type Routes = {
  auth: {
    login: string;
    signup: string;
  };
  tabs: {
    journal: string;
    profile: string;
    settings: string;
  };
  onboarding: string;
  questionnaire: string;
  screens: string;
};

export const routes: Routes = {
  auth: {
    login: '/(auth)/login',
    signup: '/(auth)/signup',
  },
  tabs: {
    journal: '/(tabs)/journal',
    profile: '/(tabs)/profile',
    settings: '/(tabs)/settings',
  },
  onboarding: '/(onboarding)',
  questionnaire: '/questionnaire',
  screens: '/(screens)',
};

/**
 * Root route component that redirects to the appropriate route based on auth state
 */
export default function Root() {
  const { isAuthenticated, authState } = useInstance();
  
  console.log('[Routes] Current auth state:', authState);
  
  // During initialization, don't redirect yet
  if (authState === undefined) {
    console.log('[Routes] Auth state undefined, waiting for initialization');
    return null;
  }
  
  const targetRoute = isAuthenticated ? routes.tabs.journal : routes.auth.login;
  console.log('[Routes] Redirecting to:', targetRoute);
  
  return <Redirect href={targetRoute} />;
} 