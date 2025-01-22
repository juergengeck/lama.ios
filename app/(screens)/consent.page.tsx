import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { Colors } from '@src/constants/Colors';

export default function ConsentPage() {
  const { instance } = useInstance();

  return (
    <View style={styles.container}>
      <Text variant="headlineMedium" style={styles.title}>
        Consent Settings
      </Text>
      <Text style={styles.subtitle}>
        Your consent settings will appear here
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