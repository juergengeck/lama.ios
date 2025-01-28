import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  console.warn('=== RENDERING TABS INDEX PAGE ===');
  
  return (
    <ScrollView style={styles.container}>
      <TopicsCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
}); 