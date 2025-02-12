import { Redirect } from 'expo-router';
import { routes } from '@app/routes';

export default function AuthIndex() {
  return <Redirect href={routes.auth.login} />;
} 