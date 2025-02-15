/**
 * Login Page Component
 * 
 * Handles user authentication through email/password login.
 * Features:
 * - Email/password form with validation
 * - Error handling and display
 * - Loading state management
 * - Demo credentials prefilled
 * - Navigation to signup
 */

import React, { useState } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput, useTheme, Button } from 'react-native-paper';
import { Link, useRouter } from 'expo-router';
import { useAuth } from '@src/providers/app/AuthProvider';
import { useInstance } from '@src/providers/app';
import { routes } from '@app/routes';
import { AuthLogo } from '@src/components/auth/AuthLogo';
import { APP_CONFIG } from '@src/config/app';
import LoadingView from '@src/components/LoadingView';

// Demo credentials
const DEMO_USERNAME = 'demo';
const DEMO_PASSWORD = 'demo123';

/**
 * Login Page Component
 * 
 * @returns {JSX.Element} Login page component
 */
export default function LoginScreen() {
  const [username, setUsername] = useState(DEMO_USERNAME);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [initializingApp, setInitializingApp] = useState(false);
  const { authenticator } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const { instance } = useInstance();

  const handleLogin = async () => {
    if (loading || initializingApp) return;
    setLoading(true);
    setError('');

    try {
      console.log('[Login] Attempting login with:', { username, appName: APP_CONFIG.name });
      await authenticator.loginOrRegister(username, password, APP_CONFIG.name);
      console.log('[Login] Login successful');
      
      // Wait for auth state to be ready
      await new Promise<void>((resolve) => {
        const unsubscribe = authenticator.authState.onStateChange((fromState, toState) => {
          if (toState === 'logged_in') {
            unsubscribe();
            resolve();
          }
        });
        
        // Check current state
        if (authenticator.authState.currentState === 'logged_in') {
          unsubscribe();
          resolve();
        }
      });

      setLoading(false);
      setInitializingApp(true);

      // Wait for model to be initialized
      if (instance) {
        console.log('[Login] Initializing app...');
        await instance.init();
        
        // Wait for journal model to be ready
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Journal initialization timeout')), 10000);
          
          // Check every 100ms if the journal model is ready
          const checkInterval = setInterval(() => {
            if (instance.journalModel?.state.currentState === 'Initialised') {
              clearTimeout(timeout);
              clearInterval(checkInterval);
              resolve();
            }
          }, 100);

          // Initial check
          if (instance.journalModel?.state.currentState === 'Initialised') {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve();
          }
        });
        
        console.log('[Login] App initialized');
      }

      // Navigate to journal tab
      router.replace(routes.tabs.journal);
    } catch (err) {
      console.error('[Login] Login failed:', err);
      if (err instanceof Error) {
        console.error('[Login] Error stack:', err.stack);
        setError(err.message);
      } else {
        setError('Login failed');
      }
    } finally {
      setLoading(false);
      setInitializingApp(false);
    }
  };

  if (initializingApp) {
    return <LoadingView message="Initializing app..." />;
  }

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.logoContainer}>
        <AuthLogo fillHeight />
      </View>
      <View style={styles.formContainer}>
        <TextInput
          mode="flat"
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoComplete="username"
          disabled={loading}
          error={!!error}
          style={styles.input}
        />

        <TextInput
          mode="flat"
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          disabled={loading}
          error={!!error}
          style={styles.input}
        />

        {error ? (
          <Text variant="bodySmall" style={[styles.errorText, { color: theme.colors.error }]}>
            {error}
          </Text>
        ) : null}

        <Button
          mode="contained"
          onPress={handleLogin}
          loading={loading}
          disabled={loading || initializingApp || !username || !password}
          style={[styles.button, { borderRadius: 8 }]}
        >
          Login
        </Button>

        <Link href={routes.auth.signup}>
          <Button mode="text" style={styles.link}>
            Don't have an account? Sign up
          </Button>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  logoContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    marginBottom: 32,
  },
  formContainer: {
    padding: 16,
    paddingBottom: 48,
  },
  input: {
    backgroundColor: 'transparent',
    marginBottom: 24,
  },
  button: {
    marginBottom: 24,
  },
  errorText: {
    textAlign: 'center',
    marginBottom: 16,
  },
  link: {
    textAlign: 'center',
    fontSize: 16,
    paddingVertical: 8,
  }
}); 