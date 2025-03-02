import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  const { styles: themedStyles } = useAppTheme();
  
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
}); 