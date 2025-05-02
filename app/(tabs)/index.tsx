import React from 'react';
import { ScrollView } from 'react-native';
import { TopicsCard } from '@src/components/home/TopicsCard';
import { JournalCard } from '@src/components/home/JournalCard';
import { ScreenLayout } from '@src/components/layout';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  return (
    <ScreenLayout>
      <ScrollView>
        <TopicsCard />
        <JournalCard />
      </ScrollView>
    </ScreenLayout>
  );
} 