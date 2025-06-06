import React from 'react';
import { ScrollView, StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { useInstance } from '@src/providers/app';

console.log('=== LOADING TABS HOME PAGE ===');

export default function TabsHome() {
  const { styles: themedStyles } = useAppTheme();
  const { t } = useTranslation(Namespaces.NAVIGATION);
  
  // Use same hook as Messages tab for consistency and reactivity
  const { instance, isAuthenticated, models } = useInstance();
  
  console.log(`[TabsHome] Auth state: ${isAuthenticated ? 'authenticated' : 'not authenticated'}, models available: ${!!models}`);
  
  // If not authenticated or models not available, show loading
  if (!isAuthenticated || !models) {
    console.log('[TabsHome] Not authenticated or models not available yet');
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