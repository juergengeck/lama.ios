import React, { useState } from 'react';
import { StyleSheet, View, ScrollView, Alert, Platform } from 'react-native';
import { Text, Button, ActivityIndicator } from 'react-native-paper';
import { Stack } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function DataManagementScreen() {
  const [loading, setLoading] = useState(false);

  async function handleImport() {
    try {
      setLoading(true);
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true
      });

      if (result.canceled) {
        return;
      }

      const fileUri = result.assets[0].uri;
      const fileContent = await FileSystem.readAsStringAsync(fileUri);
      const data = JSON.parse(fileContent);

      // TODO: Implement microdata-imploder functionality
      console.log('Importing data:', data);

      Alert.alert(
        'Import Successful',
        'Your data has been imported successfully.'
      );
    } catch (error) {
      console.error('Import failed:', error);
      Alert.alert(
        'Import Failed',
        'Failed to import data. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleExport() {
    try {
      setLoading(true);

      // TODO: Implement microdata-exploder functionality
      const data = {
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        data: {}
      };

      const fileUri = `${FileSystem.cacheDirectory}digionko-export-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(data, null, 2));

      if (Platform.OS === 'ios') {
        await Sharing.shareAsync(fileUri);
      } else {
        // Android: Save to downloads
        const downloadPath = `${FileSystem.documentDirectory}digionko-export-${Date.now()}.json`;
        await FileSystem.copyAsync({
          from: fileUri,
          to: downloadPath
        });
        Alert.alert(
          'Export Successful',
          'Your data has been exported successfully.'
        );
      }
    } catch (error) {
      console.error('Export failed:', error);
      Alert.alert(
        'Export Failed',
        'Failed to export data. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.container}>
      <Stack.Screen
        options={{
          title: 'Data Management',
          headerLargeTitle: false,
        }}
      />

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" />
          <Text style={styles.loadingText}>Processing...</Text>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons name="database-import" size={24} color="#004397" />
              <Text variant="titleLarge" style={styles.sectionTitle}>Import Data</Text>
            </View>
            <Text style={styles.description}>
              Import your data from a backup file. This will merge the imported data with your existing data.
            </Text>
            <Button
              mode="contained"
              onPress={handleImport}
              style={styles.button}
              icon="database-import"
            >
              Import Data
            </Button>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons name="database-export" size={24} color="#004397" />
              <Text variant="titleLarge" style={styles.sectionTitle}>Export Data</Text>
            </View>
            <Text style={styles.description}>
              Export all your data to a backup file. You can use this file to restore your data later.
            </Text>
            <Button
              mode="contained"
              onPress={handleExport}
              style={styles.button}
              icon="database-export"
            >
              Export Data
            </Button>
          </View>

          <View style={styles.infoSection}>
            <MaterialCommunityIcons name="information" size={20} color="#666" />
            <Text style={styles.infoText}>
              Your exported data will include all questionnaires, health data, and settings. Make sure to keep your backup file in a secure location.
            </Text>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    paddingTop: 16,
  },
  content: {
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 300,
  },
  loadingText: {
    marginTop: 16,
    color: '#666',
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    marginLeft: 8,
  },
  description: {
    color: '#666',
    marginBottom: 16,
  },
  button: {
    marginTop: 8,
  },
  infoSection: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginTop: 8,
  },
  infoText: {
    flex: 1,
    marginLeft: 12,
    color: '#666',
  },
}); 