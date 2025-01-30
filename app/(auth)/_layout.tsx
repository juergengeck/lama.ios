import { Stack } from 'expo-router';
import { AuthProvider } from '@src/providers/app/AuthProvider';
import { useOne } from '@src/providers/app/OneProvider';
import { useTheme } from '@src/providers/app/AppTheme';

console.log('[AuthLayout] Starting to load auth layout');

export default function AuthLayout() {
  console.log('[AuthLayout] Rendering auth layout');
  const { authenticator } = useOne();
  const { theme } = useTheme();

  if (!authenticator) {
    return null;
  }
  
  return (
    <AuthProvider authenticator={authenticator}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { 
            backgroundColor: theme?.colors.background 
          },
          animation: 'fade',
          presentation: 'transparentModal'
        }}
      />
    </AuthProvider>
  );
} 