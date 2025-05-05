import React, { useEffect, useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';
import { Namespaces } from '@src/i18n/namespaces';
import { View } from 'react-native';
import { IconButton } from 'react-native-paper';
import { OneProvider } from '@src/providers/app/OneProvider';
import { getAuthenticator } from '@src/initialization';
import { ActivityIndicator } from 'react-native';

console.log('=== LOADING TABS LAYOUT ===');

export default function TabsLayout() {
  const { t } = useTranslation(Namespaces.NAVIGATION);
  const theme = useTheme();
  const router = useRouter();
  const [authenticator, setAuthenticator] = useState(getAuthenticator());
  const [ready, setReady] = useState(false);
  
  // Ensure we have an authenticator and it's in the logged_in state
  useEffect(() => {
    const auth = getAuthenticator();
    if (auth) {
      console.log('[TabsLayout] Got authenticator, current state:', auth.authState.currentState);
      setAuthenticator(auth);
      
      // Check if already logged in
      if (auth.authState.currentState === 'logged_in') {
        setReady(true);
      }
      
      // Listen for auth state changes
      const unsubscribe = auth.authState.onStateChange.listen((_, newState) => {
        console.log(`[TabsLayout] Auth state changed to: ${newState}`);
        setReady(newState === 'logged_in');
      });
      
      return () => unsubscribe();
    } else {
      // If no auth, this route shouldn't be accessible
      console.error('[TabsLayout] No authenticator available, navigating to auth');
      router.replace('/(auth)');
    }
  }, [router]);
  
  // Show loading while not ready
  if (!ready || !authenticator) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }
  
  // Once ready, render tabs with OneProvider
  return (
    <OneProvider authenticator={authenticator}>
      <Tabs 
        screenOptions={{ 
          headerStyle: {
          },
          headerRight: () => (
            <MaterialCommunityIcons
              name="cog"
              size={24}
              color={theme.colors.primary}
              style={{ marginRight: 16 }}
              onPress={() => router.push('/(screens)/settings')}
            />
          ),
          tabBarStyle: {
            backgroundColor: theme.colors.background,
            borderTopColor: theme.colors.outline,
          },
        }}
      >
        <Tabs.Screen 
          name="index" 
          options={{
            title: t('tabs.home'),
            tabBarLabel: t('tabs.home'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="home" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen 
          name="messages" 
          options={{
            title: t('tabs.messages'),
            tabBarLabel: t('tabs.messages'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="message" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen 
          name="journal" 
          options={{
            title: t('tabs.journal'),
            tabBarLabel: t('tabs.journal'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="notebook" size={size} color={color} />
            ),
            headerRight: () => (
              <View style={{ flexDirection: 'row', marginRight: 8 }}>
                <IconButton
                  icon="home"
                  size={24}
                  iconColor={theme.colors.primary}
                  onPress={() => router.push('/(tabs)/')}
                  style={{ margin: 0, marginRight: 8 }}
                />
                <IconButton
                  icon="calendar"
                  size={24}
                  iconColor={theme.colors.primary}
                  onPress={() => router.push('/(screens)/calendar')}
                  style={{ margin: 0 }}
                />
              </View>
            ),
          }}
        />
        <Tabs.Screen 
          name="contacts" 
          options={{
            title: t('tabs.contacts'),
            tabBarLabel: t('tabs.contacts'),
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="account-group" size={size} color={color} />
            ),
          }}
        />
      </Tabs>
    </OneProvider>
  );
} 