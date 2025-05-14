import { Redirect } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';

type Routes = {
  auth: {
    login: string;
    signup: string;
  };
  tabs: {
    index: string;
    journal: string;
    profile: string;
    settings: string;
  };
  onboarding: string;
  questionnaire: string;
  screens: {
    welcome: string;
    settings: string;
    dataManagement: string;
    consent: string;
    health: string;
    tasks: string;
    editProfile: string;
    languageSelection: string;
    about: string;
    chat: string;
    inquiriesAndStudies: string;
    udpDiagnostic: string;
    quicTest: string;
    addContact: string;
    editContact: string;
    contactDetails: string;
    deviceList: string;
  };
};

export const routes: Routes = {
  auth: {
    login: '/(auth)/login',
    signup: '/(auth)/signup',
  },
  tabs: {
    index: '/(tabs)',
    journal: '/(tabs)/journal',
    profile: '/(tabs)/profile',
    settings: '/(screens)/settings',
  },
  onboarding: '/(onboarding)',
  questionnaire: '/questionnaire',
  screens: {
    welcome: '/(screens)/welcome',
    settings: '/(screens)/settings',
    dataManagement: '/(screens)/data-management',
    consent: '/(screens)/consent',
    health: '/(screens)/health',
    tasks: '/(screens)/tasks',
    editProfile: '/(screens)/edit-profile',
    languageSelection: '/(screens)/language-selection',
    about: '/(screens)/about',
    chat: '/(screens)/chat',
    inquiriesAndStudies: '/(screens)/inquiries-and-studies',
    udpDiagnostic: '/(screens)/udp-diagnostic',
    quicTest: '/(screens)/quic-test',
    addContact: '/(screens)/contacts/add-contact',
    editContact: '/(screens)/contacts/edit',
    contactDetails: '/(screens)/contacts',
    deviceList: '/(screens)/device-list',
  },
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
  
  // Show welcome page if not authenticated
  const targetRoute = isAuthenticated ? routes.tabs.index : routes.screens.welcome;
  console.log('[Routes] Redirecting to:', targetRoute);
  
  return <Redirect href={targetRoute} />;
} 