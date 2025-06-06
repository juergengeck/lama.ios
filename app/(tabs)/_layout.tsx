import React, { useEffect, useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme, IconButton } from 'react-native-paper';
import { Namespaces } from '@src/i18n/namespaces';
import { View } from 'react-native';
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
        console.log('[TabsLayout] Auth state is logged_in, setting ready to true');
        setReady(true);
      }
      
      // Listen for auth state changes
      const unsubscribe = auth.authState.onStateChange.listen((_, newState) => {
        console.log(`[TabsLayout] Auth state changed to: ${newState}`);
        console.log(`[TabsLayout] Setting ready state to: ${newState === 'logged_in'}`);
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
            backgroundColor: theme.colors.background,
            elevation: 0,
            shadowOpacity: 0,
            borderBottomWidth: 0,
            height: 120, // Increase header height to accommodate larger title and padding
          },
          headerTitleStyle: {
            fontWeight: 'bold',
            fontSize: 34, // Large Apple-style title
            color: theme.colors.onBackground,
            textAlign: 'left', // Apple-style left alignment
            marginLeft: 16, // Standard padding from theme
            alignSelf: 'flex-start', // Force left alignment
            marginTop: 8, // Add some top margin
            paddingBottom: 16, // Add 16px padding below the title
          },
          headerTitleAlign: 'left', // Expo Router specific left alignment
          headerShadowVisible: false,
          headerTitleContainerStyle: {
            left: 0, // Align title container to the left
            right: 60, // Leave space for the header buttons
          },
          headerRight: () => (
            <IconButton
              icon="cog"
              size={24}
              onPress={() => router.push('/(screens)/settings')}
              iconColor={theme.colors.primary}
              style={{ marginRight: 8 }}
            />
          ),
          tabBarStyle: {
            backgroundColor: theme.colors.background,
            borderTopColor: theme.colors.outline,
          },
        }}
      >
        <Tabs.Screen 
          name="home" 
          options={{
            title: t('navigation:home.title', { defaultValue: 'Home' }),
            tabBarLabel: 'Home',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="home" size={size} color={color} />
            ),
            headerTitleContainerStyle: {
              left: 0, // Align title container to the left
              right: 100, // Leave space for both QR code and settings buttons
            },
            headerRight: () => (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <IconButton
                  icon="qrcode"
                  size={24}
                  onPress={() => router.push('/(screens)/network-settings?tab=connection')}
                  iconColor={theme.colors.primary}
                  style={{ marginRight: 4 }}
                />
                <IconButton
                  icon="cog"
                  size={24}
                  onPress={() => router.push('/(screens)/settings')}
                  iconColor={theme.colors.primary}
                  style={{ marginRight: 8 }}
                />
              </View>
            ),
          }}
        />
        <Tabs.Screen 
          name="messages" 
          options={{
            tabBarLabel: 'Messages',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="message" size={size} color={color} />
            ),
            title: t('navigation:messages.title', { defaultValue: 'Messages' }),
            headerRight: () => (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <IconButton
                  icon="account-plus"
                  size={24}
                  onPress={() => router.push('/(screens)/contacts/invite')}
                  iconColor={theme.colors.primary}
                />
                <IconButton
                  icon="cog"
                  size={24}
                  onPress={() => router.push('/(screens)/settings')}
                  iconColor={theme.colors.primary}
                  style={{ marginLeft: 8, marginRight: 8 }}
                />
              </View>
            ),
          }}
        />
        <Tabs.Screen 
          name="journal" 
          options={{
            title: t('navigation:journal.title', { defaultValue: 'Journal' }),
            tabBarLabel: 'Journal',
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
            title: t('navigation:contacts.title', { defaultValue: 'Contacts' }),
            tabBarLabel: 'Contacts',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="account-group" size={size} color={color} />
            ),
          }}
        />
      </Tabs>
    </OneProvider>
  );
} 