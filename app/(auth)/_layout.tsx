import { Stack } from 'expo-router';
import { AuthProvider } from '@src/providers/app/AuthProvider';
import { useOne } from '@src/providers/app/OneProvider';

console.log('[AuthLayout] Starting to load auth layout');

export default function AuthLayout() {
  console.log('[AuthLayout] Rendering auth layout');
  const { authenticator } = useOne();

  if (!authenticator) {
    return null;
  }
  
  return (
    <AuthProvider authenticator={authenticator}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'white' }
        }}
      />
    </AuthProvider>
  );
} 