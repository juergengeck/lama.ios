import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';

console.log('=== LOADING TABS LAYOUT ===');

export default function TabsLayout() {
  console.warn('=== RENDERING TABS LAYOUT ===');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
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
          title: t('screens.home.title'),
          tabBarLabel: t('screens.home.tab'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="tasks" 
        options={{
          title: t('screens.tasks.title'),
          tabBarLabel: t('screens.tasks.tab'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="format-list-checks" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="journal" 
        options={{
          title: t('screens.journal.title'),
          tabBarLabel: t('screens.journal.tab'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="notebook" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="calendar" 
        options={{
          title: t('screens.calendar.title'),
          tabBarLabel: t('screens.calendar.tab'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="calendar" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="messages" 
        options={{
          title: t('screens.messages.title'),
          tabBarLabel: t('screens.messages.tab'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="message" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
} 