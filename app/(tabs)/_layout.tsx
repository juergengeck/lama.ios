import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';
import { Namespaces } from '@src/i18n/namespaces';
import { View } from 'react-native';
import { IconButton } from 'react-native-paper';

console.log('=== LOADING TABS LAYOUT ===');

export default function TabsLayout() {
  const { t } = useTranslation(Namespaces.NAVIGATION);
  const theme = useTheme();
  const router = useRouter();
  
  return (
    <Tabs 
      screenOptions={{ 
        headerStyle: {
          backgroundColor: theme.colors.background,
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
  );
} 