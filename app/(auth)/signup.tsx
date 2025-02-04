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
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput, useTheme, Button } from 'react-native-paper';
import { Link, useRouter } from 'expo-router';
import { useOne } from '@src/providers/app/OneProvider';
import { routes } from '@app/routes';
import { AuthLogo } from '@src/components/auth/AuthLogo';
import { APP_CONFIG } from '@src/config/app';

// Demo credentials
const DEMO_USERNAME = 'demo';
const DEMO_PASSWORD = 'demo123';

/**
 * Signup form state interface
 */
interface SignupFormState {
  username: string;
  password: string;
  isLoading: boolean;
  error: Error | null;
}

/**
 * Signup Page Component
 * 
 * @returns {JSX.Element} Signup page component
 */
export default function SignupPage() {
  const { authenticator } = useOne();
  const router = useRouter();
  const theme = useTheme();
  const [formState, setFormState] = useState<SignupFormState>({
    username: DEMO_USERNAME,
    password: DEMO_PASSWORD,
    isLoading: false,
    error: null
  });

  /**
   * Handles form field changes
   * 
   * @param field - Field name to update
   * @param value - New value for the field
   */
  const handleFieldChange = (field: keyof SignupFormState, value: string) => {
    setFormState(prev => ({
      ...prev,
      [field]: value,
      error: null
    }));
  };

  /**
   * Handles form submission
   */
  const handleSubmit = async () => {
    setFormState(prev => ({
      ...prev,
      isLoading: true,
      error: null
    }));

    try {
      await authenticator.loginOrRegister(formState.username, formState.password, APP_CONFIG.name);
      router.replace(routes.tabs.journal);
    } catch (error) {
      setFormState(prev => ({
        ...prev,
        error: error instanceof Error ? error : new Error('Signup failed')
      }));
    } finally {
      setFormState(prev => ({
        ...prev,
        isLoading: false
      }));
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
          value={formState.username}
          onChangeText={(value: string) => handleFieldChange('username', value)}
          autoCapitalize="none"
          autoComplete="username"
          disabled={formState.isLoading}
          error={!!formState.error}
          style={styles.input}
        />

        <TextInput
          mode="flat"
          label="Password"
          value={formState.password}
          onChangeText={(value: string) => handleFieldChange('password', value)}
          secureTextEntry
          autoComplete="password"
          disabled={formState.isLoading}
          error={!!formState.error}
          style={styles.input}
        />
        
        {formState.error && (
          <Text variant="bodySmall" style={[styles.errorText, { color: theme.colors.error }]}>
            {formState.error.message}
          </Text>
        )}
        
        <Button
          mode="contained"
          onPress={handleSubmit}
          loading={formState.isLoading}
          disabled={formState.isLoading || !formState.username || !formState.password}
          style={[styles.button, { borderRadius: 8 }]}
        >
          Sign Up
        </Button>
        
        <Link href="/(auth)/login" asChild>
          <Text style={[styles.link, { color: theme.colors.primary }]}>
            Already have an account? Login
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