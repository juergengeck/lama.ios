import { Redirect } from 'expo-router';
import React from 'react';
import { routes } from './routes';
import { getAuthenticator } from '@src/initialization';

console.log('=== LOADING INDEX PAGE ===');

/**
 * App entry point that intelligently redirects based on authentication state.
 * No timeouts, no defensive code - just direct routing based on auth state.
 */
export default function Index() {
  // Get authentication state directly
  const auth = getAuthenticator();
  const authState = auth?.authState?.currentState;
  
  console.log(`[Index] Auth state: ${authState}`);
  
  // Simple routing logic - either logged in or not
  if (authState === 'logged_in') {
    console.log('[Index] User is logged in, redirecting to home');
    return <Redirect href={routes.tabs.index} />;
  } else {
    console.log('[Index] User not logged in, redirecting to login');
    return <Redirect href={routes.auth.login} />;
  }
} 