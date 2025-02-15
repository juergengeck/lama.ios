import { Stack } from 'expo-router';
import { AuthProvider } from '@src/providers/app/AuthProvider';
import { useOne } from '@src/providers/app/OneProvider';
import { useTheme } from '@src/providers/app/AppTheme';

export default function AuthLayout() {
  const { theme } = useTheme();
  const { authenticator } = useOne();

  if (!authenticator) {
    return null;
  }
  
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