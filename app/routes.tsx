import { Redirect } from 'expo-router';
import { useOne } from '@src/providers/app/OneProvider';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useTheme } from '@src/providers/app/AppTheme';

export const routes = {
  auth: {
    login: '/(auth)/login',
    signup: '/(auth)/signup',
    welcome: '/(auth)/welcome',
  },
  tabs: {
    index: '/(tabs)/',
    journal: '/(tabs)/journal',
    profile: '/(tabs)/profile',
    settings: '/(screens)/settings',
  },
  screens: {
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
    llmSettings: '/(screens)/llm-settings',
  },
};

/**
 * Root route component that handles basic app routing
 * Manages initialization states and auth flow
 */
export default function Root() {
  const { authenticator, isInitializing } = useOne();
  const { theme } = useTheme();
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    if (!authenticator) return;

    let mounted = true;
    console.log('[Routes] Setting up auth state handler');

    // Check initial state
    const currentState = authenticator.authState.currentState;
    console.log('[Routes] Initial auth state:', currentState);
    if (mounted) {
      setIsAuthenticated(currentState === 'logged_in');
      setIsAuthReady(true);
    }

    // Listen for auth state changes
    const unsubscribe = authenticator.authState.onStateChange((fromState: string, toState: string) => {
      console.log(`[Routes] Auth state changed: ${fromState} -> ${toState}`);
      if (!mounted) return;

      if (toState === 'logged_in') {
        setIsAuthenticated(true);
      } else if (toState === 'logged_out') {
        setIsAuthenticated(false);
      }
      setIsAuthReady(true);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [authenticator]);

  // Show loading while initializing
  if (isInitializing || !isAuthReady) {
    return (
      <View style={{ 
        flex: 1, 
        justifyContent: 'center', 
        alignItems: 'center', 
        backgroundColor: theme.colors.background 
      }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  // Not authenticated - go to login
  if (!isAuthenticated) {
    console.log('[Routes] Not authenticated, redirecting to login');
    return <Redirect href={routes.auth.login} />;
  }

  // Authenticated - go to main app
  console.log('[Routes] Authenticated, redirecting to start screen');
  return <Redirect href={routes.tabs.index} />;
} 