import { Redirect } from 'expo-router';
import { useInstance } from '@src/providers/app/useInstance';
import { routes } from './routes';

console.log('=== LOADING INDEX PAGE ===');

export default function Index() {
  console.warn('=== RENDERING INDEX PAGE ===');
  const { isAuthenticated } = useInstance();
  
  // Show welcome page if not authenticated, otherwise redirect to journal
  return <Redirect href={isAuthenticated ? routes.tabs.journal : routes.screens.welcome} />;
} 