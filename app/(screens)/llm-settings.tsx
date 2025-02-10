/**
 * LLM Settings Screen
 * 
 * Provides interface for configuring LLM providers and settings.
 * Uses the LLMModelManager component for all LLM-related operations.
 */

import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { LLMModelManager } from '@src/components/settings/LLMModelManager';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@src/providers/app/AppTheme';

export default function LLMSettingsScreen() {
  const { t } = useTranslation();
  const settings = useSettings();
  const { styles: themedStyles } = useTheme();

  return (
    <SafeAreaView style={themedStyles.screenContainer}>
      <Stack.Screen
        options={{
          title: t('settings.llm.title')
        }}
      />
      <ScrollView 
        contentInsetAdjustmentBehavior="automatic"
        style={styles.container}
      >
        <LLMModelManager
          loading={settings.isLoading}
          error={settings.error || undefined}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  }
}); 