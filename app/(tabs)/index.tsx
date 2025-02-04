import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  return (
    <ScrollView style={styles.container}>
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