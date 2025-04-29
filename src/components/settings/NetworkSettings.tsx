import React from 'react';
import { View, StyleSheet } from 'react-native';
import { List, Switch, ActivityIndicator, useTheme, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { useNetworkSettings } from '@src/hooks/useNetworkSettings';
import { routes } from '../../../app/routes';

/**
 * NetworkSettings component
 * Displays network-related settings including device discovery and connection settings
 */
export function NetworkSettings() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  
  // Use the network settings hook
  const {
    discoveryEnabled,
    leuteConnected,
    isLoading,
    toggleDiscovery
  } = useNetworkSettings();
  
  return (
    <View>
      {/* Network Discovery Toggle */}
      <List.Item
        title="Device Network Discovery"
        description="Allow discovery of ESP32 devices on your local network"
        left={props => <List.Icon {...props} icon="access-point" />}
        right={() => (
          isLoading ? (
            <ActivityIndicator size="small" style={styles.loader} />
          ) : (
            <Switch
              value={discoveryEnabled}
              onValueChange={toggleDiscovery}
              disabled={isLoading}
              color={theme.colors.primary}
            />
          )
        )}
      />
      
      {/* Device List Link */}
      <List.Item
        title="Device List"
        description="View and manage discovered devices on your network"
        left={props => <List.Icon {...props} icon="devices" />}
        right={props => <List.Icon {...props} icon="chevron-right" />}
        onPress={() => router.push(routes.screens.deviceList)}
      />
      
      {/* Advanced Network Settings Link */}
      <List.Item
        title="Network Settings"
        description="Configure network discovery, connections, and diagnostics"
        left={props => <List.Icon {...props} icon="lan" />}
        right={props => <List.Icon {...props} icon="chevron-right" />}
        onPress={() => router.push('/(screens)/network-settings')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginRight: 8
  }
});

export default NetworkSettings; 