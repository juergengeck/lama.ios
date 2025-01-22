import { Stack } from 'expo-router';
import React from 'react';

/**
 * Layout for questionnaire screens.
 * 
 * This layout provides a stack navigator for the questionnaire screens,
 * allowing proper navigation and back button functionality.
 */
export default function QuestionnaireLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="[id].page"
        options={{
          headerShown: true,
        }}
      />
    </Stack>
  );
} 