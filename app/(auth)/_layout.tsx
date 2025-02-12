import { Stack } from 'expo-router';
import { AuthProvider } from '@src/providers/app/AuthProvider';
import { useOne } from '@src/providers/app/OneProvider';
import { useTheme } from '@src/providers/app/AppTheme';
import { View, ActivityIndicator } from 'react-native';

console.log('[AuthLayout] Starting to load auth layout');

export default function AuthLayout() {
  console.log('[AuthLayout] Rendering auth layout');
  const { theme } = useTheme();
  const { authenticator, isInitializing } = useOne();

  console.log('[AuthLayout] State:', { authenticator: !!authenticator, isInitializing });

  // Show loading while initializing
  if (isInitializing) {
    console.log('[AuthLayout] Still initializing, showing loading');
    return (
      <View style={{ 
        flex: 1, 
        backgroundColor: theme.colors.background,
        justifyContent: 'center',
        alignItems: 'center'
      }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  // Wait for authenticator
  if (!authenticator) {
    console.log('[AuthLayout] No authenticator yet, showing blank');
    return (
      <View style={{ 
        flex: 1, 
        backgroundColor: theme.colors.background 
      }} />
    );
  }
  
  console.log('[AuthLayout] Rendering auth stack');
  return (
    <AuthProvider authenticator={authenticator}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { 
            backgroundColor: theme.colors.background 
          }
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
      </Stack>
    </AuthProvider>
  );
} 