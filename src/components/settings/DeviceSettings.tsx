import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { List, Switch, Text, TextInput, IconButton, useTheme, Divider, MD3Theme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useDeviceSettings } from '@src/hooks/useDeviceSettings';
import type { ESP32DeviceSettings } from '@src/types/device';
import { createThemedStyles } from '@src/constants/ThemeStyles';

/**
 * DeviceSettings component for managing device discovery and connected devices
 */
export function DeviceSettings() {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const { 
    deviceSettings, 
    deviceConfig,
    isLoading,
    error,
    toggleDiscovery,
    toggleAutoConnect,
    toggleAddOnlyConnectedDevices,
    setDiscoveryPort,
    removeDevice,
    updateDevice,
    getDevices
  } = useDeviceSettings();
  
  const [discoveryPort, setDiscoveryPortValue] = useState('');
  const [portError, setPortError] = useState('');

  // Create themed styles
  const styles = React.useMemo(() => createStyles(theme), [theme]);

  // Initialize discovery port from settings
  useEffect(() => {
    if (deviceSettings) {
      setDiscoveryPortValue(deviceSettings.discoveryPort.toString());
    }
  }, [deviceSettings]);

  // Update discovery port
  const handleUpdateDiscoveryPort = async () => {
    const port = parseInt(discoveryPort, 10);
    if (isNaN(port) || port < 1024 || port > 65535) {
      setPortError(t('settings.device.portError'));
      return;
    }
    
    try {
      setPortError('');
      await setDiscoveryPort(port);
    } catch (error) {
      console.error('[DeviceSettings] Failed to update discovery port:', error);
      Alert.alert(
        t('settings.device.error'),
        t('settings.device.portError')
      );
    }
  };

  // Handle device removal
  const handleRemoveDevice = (deviceId: string) => {
    Alert.alert(
      t('settings.device.removeTitle'),
      t('settings.device.removeConfirm'),
      [
        {
          text: t('common:cancel'),
          style: 'cancel'
        },
        {
          text: t('common:remove'),
          style: 'destructive',
          onPress: async () => {
            try {
              await removeDevice(deviceId);
            } catch (error) {
              console.error('[DeviceSettings] Failed to remove device:', error);
              Alert.alert(
                t('settings.device.error'),
                t('settings.device.removeError')
              );
            }
          }
        }
      ]
    );
  };

  // Toggle device enabled state
  const handleToggleDeviceEnabled = async (deviceId: string, device: ESP32DeviceSettings) => {
    try {
      await updateDevice(deviceId, {
        enabled: !device.enabled
      });
    } catch (error) {
      console.error('[DeviceSettings] Failed to toggle device enabled state:', error);
      Alert.alert(
        t('settings.device.error'),
        t('settings.device.toggleError')
      );
    }
  };

  // Render device list
  const renderDevices = () => {
    if (!deviceSettings || !getDevices || Object.keys(getDevices()).length === 0) {
      return (
        <Text style={styles.emptyText}>
          {t('settings.device.noDevices')}
        </Text>
      );
    }

    return Object.entries(getDevices()).map(([id, device]) => (
      <View key={id} style={styles.deviceItem}>
        <List.Item
          title={device.name || id}
          description={`ID: ${id.substring(0, 8)}...`}
          left={props => <List.Icon {...props} icon="devices" />}
          right={props => (
            <View style={styles.deviceControls}>
              <Switch
                value={device.enabled}
                onValueChange={() => handleToggleDeviceEnabled(id, device)}
                disabled={isLoading}
              />
              <IconButton
                icon="delete"
                iconColor={theme.colors.error}
                onPress={() => handleRemoveDevice(id)}
                disabled={isLoading}
              />
            </View>
          )}
        />
        <Divider />
      </View>
    ));
  };

  if (isLoading && !deviceSettings) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color={theme.colors.primary} />
        <Text style={{ marginTop: 8 }}>{t('settings.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Discovery Settings */}
      <List.Item
        title={t('settings.device.discovery')}
        description={t('settings.device.discoveryDescription')}
        style={styles.settingsItem}
        right={() => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Switch
              value={deviceSettings?.discoveryEnabled || false}
              onValueChange={toggleDiscovery}
              disabled={isLoading}
            />
            {isLoading && (
              <ActivityIndicator 
                size="small" 
                color={theme.colors.primary} 
                style={{ marginLeft: 8 }}
              />
            )}
          </View>
        )}
      />
      
      {/* Auto-connect Settings */}
      <List.Item
        title={t('settings.device.autoConnect')}
        description={t('settings.device.autoConnectDescription')}
        style={styles.settingsItem}
        right={() => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Switch
              value={deviceSettings?.autoConnect || false}
              onValueChange={toggleAutoConnect}
              disabled={isLoading}
            />
            {isLoading && (
              <ActivityIndicator 
                size="small" 
                color={theme.colors.primary} 
                style={{ marginLeft: 8 }}
              />
            )}
          </View>
        )}
      />
      
      {/* Add Only Connected Devices Settings */}
      <List.Item
        title={t('settings.device.addOnlyConnected', { defaultValue: 'Add only connected devices' })}
        description={t('settings.device.addOnlyConnectedDescription', { defaultValue: 'Only add devices to settings when a connection is established' })}
        style={styles.settingsItem}
        right={() => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Switch
              value={deviceSettings?.addOnlyConnectedDevices || false}
              onValueChange={toggleAddOnlyConnectedDevices}
              disabled={isLoading}
            />
            {isLoading && (
              <ActivityIndicator 
                size="small" 
                color={theme.colors.primary} 
                style={{ marginLeft: 8 }}
              />
            )}
          </View>
        )}
      />
      
      {/* Discovery Port */}
      <List.Item
        title={t('settings.device.port')}
        description={t('settings.device.portDescription', { defaultValue: 'Port for device discovery (1024-65535)' })}
        style={styles.settingsItem}
        right={() => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TextInput
              mode="outlined"
              style={{ width: 120 }}
              value={discoveryPort}
              onChangeText={setDiscoveryPortValue}
              keyboardType="number-pad"
              error={!!portError}
              maxLength={5}
              disabled={isLoading}
            />
            <IconButton
              icon="refresh"
              iconColor={theme.colors.primary}
              onPress={handleUpdateDiscoveryPort}
              disabled={isLoading}
            />
          </View>
        )}
      />
      {portError ? <Text style={styles.errorText}>{portError}</Text> : null}
      
      {/* Device List */}
      <Text style={styles.sectionTitle}>{t('settings.device.devices')}</Text>
      <View style={styles.deviceList}>
        {renderDevices()}
      </View>
    </View>
  );
}

const createStyles = (theme: MD3Theme) => StyleSheet.create({
  container: {
    width: '100%',
  },
  loadingContainer: {
    padding: 16,
    alignItems: 'center',
  },
  errorContainer: {
    padding: 16,
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  errorText: {
    color: theme.colors.error,
    paddingHorizontal: 16,
    fontSize: 12,
    marginBottom: 8,
  },
  deviceList: {
    marginTop: 8,
  },
  deviceItem: {
    marginBottom: 4,
  },
  deviceControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyText: {
    padding: 16,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  settingsItem: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
}); 