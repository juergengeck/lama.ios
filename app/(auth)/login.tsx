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
import { View, StyleSheet, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useOne } from '@src/providers/app/OneProvider';
import { Text } from '@src/components/Themed';
import { GestureResponderEvent } from 'react-native';
import { ActivityIndicator } from 'react-native';
import { routes } from '@app/routes';

// Demo credentials
const DEMO_EMAIL = 'demo@refinio.com';
const DEMO_PASSWORD = 'demo123';

/**
 * Login form state interface
 */
interface LoginFormState {
  email: string;
  password: string;
  isLoading: boolean;
  error: Error | null;
}

/**
 * Login Page Component
 * 
 * @returns {JSX.Element} Login page component
 */
export default function LoginPage() {
  const { authenticator } = useOne();
  const router = useRouter();
  const [formState, setFormState] = useState<LoginFormState>({
    email: DEMO_EMAIL,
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
  const handleFieldChange = (field: keyof LoginFormState, value: string) => {
    setFormState(prev => ({
      ...prev,
      [field]: value,
      error: null
    }));
  };

  /**
   * Handles form submission
   * 
   * @param event - Form submission event
   */
  const handleSubmit = async (event: GestureResponderEvent) => {
    event.preventDefault();
    
    setFormState(prev => ({
      ...prev,
      isLoading: true,
      error: null
    }));

    try {
      await authenticator.loginOrRegister(formState.email, formState.password, 'default');
      router.replace(routes.tabs.journal);
    } catch (error) {
      setFormState(prev => ({
        ...prev,
        error: error instanceof Error ? error : new Error('Login failed')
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
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.content}>
        <Text style={styles.title}>Welcome Back</Text>
        
        <View style={styles.field}>
          <TextInput
            style={[styles.input, formState.error && styles.inputError]}
            placeholder="Email"
            value={formState.email}
            onChangeText={(value: string) => handleFieldChange('email', value)}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!formState.isLoading}
          />
        </View>
        
        <View style={styles.field}>
          <TextInput
            style={[styles.input, formState.error && styles.inputError]}
            placeholder="Password"
            value={formState.password}
            onChangeText={(value: string) => handleFieldChange('password', value)}
            secureTextEntry
            editable={!formState.isLoading}
          />
        </View>
        
        {formState.error && (
          <Text style={styles.errorText}>{formState.error.message}</Text>
        )}
        
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, formState.isLoading && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={formState.isLoading}
          >
            <Text style={styles.buttonText}>
              Login
            </Text>
            {formState.isLoading && (
              <ActivityIndicator
                size="small"
                color="#ffffff"
                style={styles.buttonProgress}
              />
            )}
          </TouchableOpacity>
        </View>
        
        <Link href="/(auth)/signup" asChild>
          <TouchableOpacity>
            <Text style={styles.link}>Need an account? Sign Up</Text>
          </TouchableOpacity>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5'
  },
  content: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    maxWidth: 600,
    alignSelf: 'center',
    width: '100%'
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 24,
    textAlign: 'center'
  },
  field: {
    marginBottom: 20,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 4,
    paddingHorizontal: 12,
    fontSize: 16,
    backgroundColor: '#fff',
    width: '100%'
  },
  inputError: {
    borderColor: '#d32f2f'
  },
  errorText: {
    color: '#d32f2f',
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center'
  },
  buttonContainer: {
    marginVertical: 16,
  },
  button: {
    backgroundColor: '#1976d2',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 4,
    minWidth: 100,
    alignItems: 'center'
  },
  buttonDisabled: {
    backgroundColor: '#bdbdbd'
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500'
  },
  buttonProgress: {
    position: 'absolute'
  },
  link: {
    color: '#1976d2',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 16
  }
}); 