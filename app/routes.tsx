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

  // Show loading while initializing
  if (isInitializing || !authenticator) {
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

  // Let MultiUser handle the auth state
  const authState = authenticator.authState.currentState;
  console.log('[Routes] Current auth state:', authState);

  if (authState === 'logged_in') {
    console.log('[Routes] Authenticated, redirecting to start screen');
    return <Redirect href={routes.tabs.index} />;
  }

  console.log('[Routes] Not authenticated, redirecting to login');
  return <Redirect href={routes.auth.login} />;
} 