import React from 'react';
import { ScrollView, StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { Namespaces } from '@src/i18n/namespaces';
import { getModel } from '@src/initialization';

console.log('=== LOADING TABS HOME PAGE ===');

export default function TabsHome() {
  const { styles: themedStyles } = useAppTheme();
  const { t } = useTranslation(Namespaces.NAVIGATION);
  
  // Get model for conditional rendering - auth is handled by TabsLayout
  const model = getModel();
  
  console.log(`[TabsHome] Auth state: logged_in, model available: ${!!model}`);
  
  // If model not available, show loading (auth is guaranteed by TabsLayout)
  if (!model) {
    console.log('[TabsHome] Logged in but model not available yet');
    return (
      <View style={[themedStyles.screenContainer, styles.centered]}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Loading data...</Text>
      </View>
    );
  }
  
  // All requirements met, render the full page
  return (
    <ScrollView style={themedStyles.screenContainer}>
      <Stack.Screen 
        options={{ 
          title: t('tabs.home', { defaultValue: 'Home' })
        }} 
      />
      <TopicsCard />
      <JournalCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  }
}); 