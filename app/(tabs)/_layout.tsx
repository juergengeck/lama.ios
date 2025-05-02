import React, { useState, useRef, createContext, useContext } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme as usePaperTheme } from 'react-native-paper';
import { Namespaces } from '@src/i18n/namespaces';
import { View, Platform } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useTheme } from '@src/providers/app/AppTheme';

console.log('=== LOADING TABS LAYOUT ===');

// Create context for journal view mode
export const JournalViewContext = createContext<{
  viewMode: 'list' | 'calendar';
  setViewMode: (mode: 'list' | 'calendar') => void;
}>({
  viewMode: 'list',
  setViewMode: () => {}
});

export default function TabsLayout() {
  const { t } = useTranslation(Namespaces.NAVIGATION);
  const paperTheme = usePaperTheme();
  const { theme } = useTheme();
  const router = useRouter();
  
  // State for journal view mode
  const [journalViewMode, setJournalViewMode] = useState<'list' | 'calendar'>('list');
  
  // Common settings gear for the header right
  const SettingsButton = () => (
    <IconButton
      icon="cog"
      size={24}
      iconColor={paperTheme.colors.primary}
      onPress={() => router.push('/(screens)/settings')}
      style={{ marginRight: 4 }}
    />
  );
  
  // Journal header controls
  const JournalHeaderControls = () => (
    <View style={{ flexDirection: 'row', marginRight: 4 }}>
      <IconButton
        icon="format-list-bulleted"
        size={24}
        iconColor={journalViewMode === 'list' ? paperTheme.colors.primary : paperTheme.colors.onSurfaceVariant}
        onPress={() => setJournalViewMode('list')}
        style={{ marginRight: 8 }}
      />
      <IconButton
        icon="calendar"
        size={24}
        iconColor={journalViewMode === 'calendar' ? paperTheme.colors.primary : paperTheme.colors.onSurfaceVariant}
        onPress={() => setJournalViewMode('calendar')}
      />
    </View>
  );
  
  return (
    <JournalViewContext.Provider value={{ viewMode: journalViewMode, setViewMode: setJournalViewMode }}>
      <Tabs 
        screenOptions={{ 
          // Standardized header styling
          headerStyle: {
            backgroundColor: Platform.OS === 'ios' ? 
              (paperTheme.dark ? 'rgba(0,0,0,0.85)' : '#FFFFFF') : 
              paperTheme.colors.surface,
          },
          headerTitleStyle: {
            fontWeight: '600',
            fontSize: 17,
          },
          headerTintColor: paperTheme.colors.onSurface,
          headerShadowVisible: false, // No shadow for iOS style
          headerRight: () => <SettingsButton />,
          
          // Tab bar styling
          tabBarStyle: {
            backgroundColor: paperTheme.colors.background,
            borderTopColor: paperTheme.colors.outline,
            borderTopWidth: 0.5,
            elevation: 0, // Remove shadow on Android
            shadowOpacity: 0, // Remove shadow on iOS
          },
          tabBarActiveTintColor: paperTheme.colors.primary,
          tabBarInactiveTintColor: paperTheme.colors.onSurfaceVariant,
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
            // Use the custom journal header controls
            headerRight: () => <JournalHeaderControls />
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
    </JournalViewContext.Provider>
  );
} 