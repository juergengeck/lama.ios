/**
 * Calendar Screen
 * 
 * Displays and manages user calendar.
 * Based on one.baypass calendar implementation.
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { Colors } from '@src/constants/Colors';

export default function CalendarTab() {
  const { instance, authState, isAuthenticated } = useInstance();
  console.log('[Calendar] Instance state:', { instance: !!instance, authState, isAuthenticated });

  return (
    <View style={styles.container}>
      <Text variant="headlineMedium" style={styles.title}>
        Calendar
      </Text>
      <Text style={styles.subtitle}>
        Your calendar will appear here
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: Colors.background,
  },
  title: {
    textAlign: 'center',
    marginBottom: 16,
    color: Colors.text,
  },
  subtitle: {
    textAlign: 'center',
    color: Colors.textSecondary,
  },
}); 