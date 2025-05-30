/**
 * Signup Page Component
 * 
 * Handles user registration through email/password signup.
 * Features:
 * - Email/password form with validation
 * - Error handling and display
 * - Loading state management
 * - Demo credentials prefilled
 * - Navigation to login
 */

import React, { useState } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, TouchableOpacity, TextInput as TextInputRN } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Link, useRouter } from 'expo-router';
import { getAuthenticator } from '@src/initialization';
import { routes } from '@src/config/routes';
import { AuthLogo } from '@src/components/auth/AuthLogo';
import { APP_CONFIG } from '@src/config/app';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';

// Demo credentials
const DEMO_USERNAME = 'demo';
const DEMO_PASSWORD = 'demo123';

/**
 * Signup Page Component
 * 
 * @returns {JSX.Element} Signup page component
 */
export default function SignupPage() {
  const router = useRouter();
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  const [username, setUsername] = useState(DEMO_USERNAME);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignup = async () => {
    if (loading) return;
    
    setLoading(true);
    setError('');

    try {
      const authenticator = getAuthenticator();
      if (!authenticator) {
        setError('System error: Authentication service not available');
        return;
      }
      
      // Import the enhanced loginOrRegister function and credential storage
      const { loginOrRegisterWithKeys, storeCredentials } = await import('@src/initialization');
      await loginOrRegisterWithKeys(authenticator, username, password, APP_CONFIG.name);
      
      console.log('[Signup] Registration successful');
      console.log('[Signup] Auth state after registration:', authenticator.authState.currentState);
      
      // Store credentials after successful registration
      try {
        await storeCredentials(username, password);
        console.log('[Signup] Credentials stored successfully');
      } catch (credentialError) {
        console.error('[Signup] Failed to store credentials:', credentialError);
        // Don't fail the registration if credential storage fails
      }
      
      // Navigation will be handled automatically by auth state change
      // OneProvider will render the app once model is ready
    } catch (err) {
      console.error('[Signup] Signup failed:', err);
      if (err instanceof Error) {
        console.error('[Signup] Error stack:', err.stack);
        setError(err.message);
      } else {
        setError('Signup failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={[themedStyles.screenContainer]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.logoContainer}>
        <AuthLogo fillHeight />
      </View>
      <View style={styles.formContainer}>
        <View style={themedStyles.inputContainer}>
          <Text style={themedStyles.inputLabel}>Username</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoComplete="username"
            disabled={loading}
            error={!!error}
          />
        </View>

        <View style={themedStyles.inputContainer}>
          <Text style={themedStyles.inputLabel}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            disabled={loading}
            error={!!error}
          />
        </View>

        {error ? (
          <Text style={themedStyles.error}>
            {error}
          </Text>
        ) : null}

        <TouchableOpacity
          onPress={handleSignup}
          disabled={loading || !username || !password}
          style={[themedStyles.buttonPrimary, { marginTop: 16 }]}
        >
          <Text style={themedStyles.buttonPrimaryText}>
            {loading ? 'Signing up...' : 'Sign up'}
          </Text>
        </TouchableOpacity>

        <Link href={routes.auth.login} asChild>
          <TouchableOpacity style={[themedStyles.buttonLink, { marginTop: 16 }]}>
            <Text style={themedStyles.buttonLinkText}>
              Already have an account? Login
            </Text>
          </TouchableOpacity>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  logoContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: 48,
  },
  formContainer: {
    paddingHorizontal: 16,
    paddingBottom: 48,
  },
});

// Custom TextInput component that matches iOS styling
const TextInput = ({ 
  style, 
  error, 
  ...props 
}: {
  style?: any;
  error?: boolean;
  [key: string]: any;
}) => {
  const { styles: themedStyles } = useAppTheme();
  const theme = useTheme();
  
  return (
    <TextInputRN
      {...props}
      style={[
        themedStyles.input,
        error && { borderBottomColor: theme.colors.error }
      ]}
    />
  );
}; 