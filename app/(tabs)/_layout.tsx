import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';
import { Namespaces } from '@src/i18n/namespaces';

console.log('=== LOADING TABS LAYOUT ===');

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation(Namespaces.NAVIGATION);
  const theme = useTheme();
  const router = useRouter();
  
  return (
    <Tabs 
      screenOptions={{ 
        headerShown: true,
        headerStyle: {
          height: 44 + insets.top,
          backgroundColor: theme.colors.background,
        },
        headerTitleStyle: {
          fontSize: 17,
          fontWeight: '600',
        },
        headerShadowVisible: false,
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
        headerTitle: '',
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
        name="contacts" 
        options={{
          title: t('tabs.contacts'),
          tabBarLabel: t('tabs.contacts'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="account-group" size={size} color={color} />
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
        }}
      />
      <Tabs.Screen 
        name="calendar" 
        options={{
          title: t('tabs.calendar'),
          tabBarLabel: t('tabs.calendar'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="calendar" size={size} color={color} />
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
    </Tabs>
  );
} 