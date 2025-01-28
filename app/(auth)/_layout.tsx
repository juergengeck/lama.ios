import { Stack } from 'expo-router';

console.log('[AuthLayout] Starting to load auth layout');

export default function AuthLayout() {
  console.log('[AuthLayout] Rendering auth layout');
  
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'white' }
      }}
    />
  );
} 