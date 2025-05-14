import React from 'react';
import { ScrollView, StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { Stack, router } from 'expo-router';
import { Namespaces } from '@src/i18n/namespaces';
import { getModel } from '@src/initialization';
import { getAuthenticator } from '@src/initialization';
import { routes } from '@app/routes';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  const { styles: themedStyles } = useAppTheme();
  const { t } = useTranslation(Namespaces.NAVIGATION);
  
  // Check auth state and model availability
  const auth = getAuthenticator();
  const authState = auth?.authState?.currentState;
  const model = getModel();
  
  // Log state for debugging
  console.log(`[TabsIndex] Auth state: ${authState}, model available: ${!!model}`);
  
  // If not logged in, redirect to login page
  if (authState !== 'logged_in') {
    console.log('[TabsIndex] Not logged in, redirecting to login');
    // Use setTimeout to avoid immediate redirect that might cause race conditions
    React.useEffect(() => {
      router.replace(routes.auth.login);
    }, []);
    
    // Show loading while redirecting
    return (
      <View style={[themedStyles.screenContainer, styles.centered]}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Redirecting to login...</Text>
      </View>
    );
  }
  
  // If logged in but model not available, show loading
  if (!model) {
    console.log('[TabsIndex] Logged in but model not available yet');
    return (
      <View style={[themedStyles.screenContainer, styles.centered]}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Loading data...</Text>
      </View>
    );
  }
  
  // All requirements met, render the full page
  return (
    <ScrollView style={themedStyles.screenContainer}>
      <Stack.Screen 
        options={{ 
          title: t('tabs.home', { defaultValue: 'Home' })
        }} 
      />
      <TopicsCard />
      <JournalCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  }
}); 