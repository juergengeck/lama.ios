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
import { routes } from '@app/routes';
import { AuthLogo } from '@src/components/auth/AuthLogo';
import { APP_CONFIG } from '@src/config/app';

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
  const { authenticator } = useAuth();
  const theme = useTheme();
  const router = useRouter();

  const handleLogin = async () => {
    if (loading) return;
    setLoading(true);
    setError('');

    try {
      console.log('[Login] Attempting login with:', { username, appName: APP_CONFIG.name });
      await authenticator.loginOrRegister(username, password, APP_CONFIG.name);
      console.log('[Login] Login successful');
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
    }
  };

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
          disabled={loading || !username || !password}
          style={[styles.button, { borderRadius: 8 }]}
        >
          Login
        </Button>

        <Link href={routes.auth.signup} asChild>
          <Text style={[styles.link, { color: theme.colors.primary }]}>
            Don't have an account? Sign up
          </Text>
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