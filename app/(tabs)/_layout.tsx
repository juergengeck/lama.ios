import React from 'react';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

console.log('=== LOADING TABS LAYOUT ===');

export default function TabsLayout() {
  console.warn('=== RENDERING TABS LAYOUT ===');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  
  return (
    <Tabs 
      screenOptions={{ 
        headerShown: true,
        headerStyle: {
          height: 44 + insets.top,
        },
      }}
    >
      <Tabs.Screen 
        name="index" 
        options={{
          title: t('home'),
          tabBarLabel: t('home'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="tasks" 
        options={{
          title: t('tasks'),
          tabBarLabel: t('tasks'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="format-list-checks" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="journal" 
        options={{
          title: t('journal'),
          tabBarLabel: t('journal'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="notebook" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="calendar" 
        options={{
          title: t('calendar'),
          tabBarLabel: t('calendar'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="calendar" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="messages" 
        options={{
          title: t('messages'),
          tabBarLabel: t('messages'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="message" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen 
        name="settings" 
        options={{
          title: t('settings'),
          tabBarLabel: t('settings'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="cog" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
} 