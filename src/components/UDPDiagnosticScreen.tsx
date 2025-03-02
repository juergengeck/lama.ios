import React from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { UDPDiagnostic } from './UDPDiagnostic';

/**
 * Standalone UDPDiagnostic screen
 * 
 * This component provides a full-screen interface for the UDP diagnostic tool.
 */
export const UDPDiagnosticScreen: React.FC = () => {
  return (
    <SafeAreaView style={styles.container}>
      <UDPDiagnostic />
    </SafeAreaView>
  );
};

// Set navigation options
UDPDiagnosticScreen.displayName = 'ESP32 Discovery';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
}); 