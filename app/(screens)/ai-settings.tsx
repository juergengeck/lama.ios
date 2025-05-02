/**
 * AI Settings Screen
 * 
 * Centralized screen for managing all AI-related settings:
 * - AI provider configuration (API keys, endpoints)
 * - Model import and management
 * - Summary settings
 */

import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ScreenLayout, Card, SectionHeader } from '@src/components/layout';
import { List, Divider, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { useTheme } from '@src/providers/app/AppTheme';

// Component imports
import { AISettings } from '@src/components/settings/AISettings';
import { AIModelSettings } from '@src/components/settings/AIModelSettings';
import { useAISettings } from '@src/hooks/ai/useAISettings';

export default function AISettingsScreen() {
  const { t } = useTranslation('settings');
  const { theme, styles: themeStyles } = useTheme();
  const { providerConfigs, summaryConfig, updateProvider, updateSummary } = useAISettings();
  
  // Track whether import UI is shown
  const [showImportUI, setShowImportUI] = useState(false);

  return (
    <ScreenLayout>
      <Stack.Screen 
        options={{
          title: t('settings.ai.title', { defaultValue: 'AI Settings' }),
        }}
      />
      
      <ScrollView>
        {/* AI Provider Settings */}
        <SectionHeader title={t('settings.ai.providers.title', { defaultValue: 'AI PROVIDERS' })} />
        <Card>
          <AISettings 
            providerConfigs={providerConfigs}
            summaryConfig={summaryConfig}
            onUpdateProvider={updateProvider}
            onUpdateSummary={updateSummary}
          />
        </Card>
        
        {/* Model Import Section */}
        <SectionHeader title={t('settings.ai.import.title', { defaultValue: 'IMPORT MODEL' })} />
        <Card>
          <List.Item
            title={t('settings.ai.import.title', { defaultValue: 'Import Model' })}
            description={t('settings.ai.import.description', { defaultValue: 'Import an AI model from file or URL' })}
            left={props => <List.Icon {...props} icon="file-import" />}
            onPress={() => setShowImportUI(true)}
          />
          
          {showImportUI && (
            <View style={{ padding: 16 }}>
              <AIModelSettings importOnly />
            </View>
          )}
        </Card>
        
        {/* Installed Models Section */}
        <SectionHeader title={t('settings.ai.models.installed.title', { defaultValue: 'INSTALLED MODELS' })} />
        <Card>
          <AIModelSettings />
        </Card>
      </ScrollView>
    </ScreenLayout>
  );
} 