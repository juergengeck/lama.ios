import { Redirect } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { routes } from './routes';

console.log('=== LOADING INDEX PAGE ===');

export default function Index() {
  return <Redirect href="/(tabs)" />;
} 