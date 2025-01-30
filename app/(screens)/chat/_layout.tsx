import React from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

/**
 * Layout component for chat routes
 * Handles common configuration and navigation structure
 */
export default function ChatLayout() {
  const { t } = useTranslation();

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: '#fff',
        },
        headerTitleStyle: {
          fontWeight: '600',
        },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: t('chat.title'),
        }}
      />
      <Stack.Screen
        name="new"
        options={{
          title: t('chat.newTopic'),
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="[id]"
        options={{
          headerShown: false,
        }}
      />
    </Stack>
  );
} 