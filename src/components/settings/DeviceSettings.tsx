/**
 * DeviceSettings Component
 * 
 * UI component for managing ESP32 device settings:
 * - Device discovery and pairing
 * - Device configuration (capabilities, credentials)
 * - Data presentation settings
 * - Connection status and management
 * 
 * The component handles:
 * 1. Loading and displaying device configurations
 * 2. Managing device states (enabled/disabled)
 * 3. Device discovery and pairing workflow
 * 4. Synchronizing settings between UI and device settings model
 */

import React, { useCallback, useState } from 'react';
import { StyleSheet, ScrollView, View } from 'react-native';
import { Text, Surface, ActivityIndicator, useTheme, Button, Portal, Dialog } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { ESP32DeviceSettings } from '@src/recipes/device';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { useInstance } from '@src/providers/app';
import { DeviceCard } from './DeviceCard';
import { DeviceDiscoveryDialog } from './DeviceDiscoveryDialog';

export function DeviceSettings() {
  const { t } = useTranslation('device');
  const theme = useTheme();
  const { instance } = useInstance();
  const { deviceSettings, isLoading, error } = useSettings();
  const [isDiscoveryDialogVisible, setDiscoveryDialogVisible] = useState(false);

  const handleDeviceUpdate = useCallback(async (
    deviceId: string,
    update: Partial<ESP32DeviceSettings>
  ) => {
    if (!instance) return;
    try {
      const deviceManager = await instance.getModelManager();
      await deviceManager.updateDeviceSettings(deviceId, update);
    } catch (err) {
      console.error('[DeviceSettings] Failed to update device:', err);
    }
  }, [instance]);

  const handleStartDiscovery = useCallback(async () => {
    if (!instance) return;
    try {
      const deviceManager = await instance.getModelManager();
      await deviceManager.startDiscovery();
      setDiscoveryDialogVisible(true);
    } catch (err) {
      console.error('[DeviceSettings] Failed to start discovery:', err);
    }
  }, [instance]);

  const handleStopDiscovery = useCallback(async () => {
    if (!instance) return;
    try {
      const deviceManager = await instance.getModelManager();
      await deviceManager.stopDiscovery();
      setDiscoveryDialogVisible(false);
    } catch (err) {
      console.error('[DeviceSettings] Failed to stop discovery:', err);
    }
  }, [instance]);

  // Memoize device card rendering
  const renderDevice = useCallback((device: ESP32DeviceSettings) => (
    <DeviceCard
      key={device.id}
      device={device}
      onUpdate={(update) => handleDeviceUpdate(device.id, update)}
    />
  ), [handleDeviceUpdate]);

  if (isLoading) {
    return (
      <Surface style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" />
      </Surface>
    );
  }

  if (error) {
    return (
      <Surface style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text style={styles.error}>{error}</Text>
      </Surface>
    );
  }

  const devices = deviceSettings?.devices ? Object.values(deviceSettings.devices) : [];

  return (
    <>
      <ScrollView 
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text variant="titleLarge">{t('devices.title')}</Text>
          <Button 
            mode="contained" 
            onPress={handleStartDiscovery}
            icon="plus"
          >
            {t('devices.add')}
          </Button>
        </View>

        {devices.length === 0 ? (
          <Surface style={styles.emptyState}>
            <Text>{t('devices.empty')}</Text>
            <Button 
              mode="outlined" 
              onPress={handleStartDiscovery}
              style={styles.emptyStateButton}
            >
              {t('devices.startDiscovery')}
            </Button>
          </Surface>
        ) : (
          <View style={styles.deviceList}>
            {devices.map(renderDevice)}
          </View>
        )}
      </ScrollView>

      <Portal>
        <DeviceDiscoveryDialog
          visible={isDiscoveryDialogVisible}
          onDismiss={handleStopDiscovery}
        />
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  deviceList: {
    gap: 16,
  },
  emptyState: {
    padding: 24,
    alignItems: 'center',
    borderRadius: 8,
  },
  emptyStateButton: {
    marginTop: 16,
  },
  error: {
    padding: 16,
    color: 'red',
  },
}); 