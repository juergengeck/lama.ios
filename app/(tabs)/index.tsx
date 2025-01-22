import React from 'react';
import { View, Text } from 'react-native';

console.log('=== LOADING TABS INDEX PAGE ===');

export default function TabsIndex() {
  console.warn('=== RENDERING TABS INDEX PAGE ===');
  
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>Welcome to DigiOnko Tabs</Text>
    </View>
  );
} 