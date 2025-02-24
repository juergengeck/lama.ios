/**
 * DeviceDiscoveryDialog Component
 * 
 * Dialog for discovering and pairing ESP32 devices:
 * - Uses QUIC transport for discovery
 * - Creates IoM requests for pairing
 * - Shows discovery status
 */

import React, { useCallback, useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView } from 'react-native';
import { Dialog, Portal, Text, Button, List, ActivityIndicator, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { useSettings } from '@src/providers/app/SettingsProvider';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Device } from '@src/models/device/DeviceDiscoveryManager';

interface DeviceDiscoveryDialogProps {
  visible: boolean;
  onDismiss: () => void;
}

interface DiscoveredDevice {
  id: string;
  name: string;
  isPairing?: boolean;
  pairingError?: string;
}

export function DeviceDiscoveryDialog({ visible, onDismiss }: DeviceDiscoveryDialogProps) {
  const { t } = useTranslation('device');
  const theme = useTheme();
  const { instance } = useInstance();
  const { deviceSettings } = useSettings();
  const [discoveredDevices, setDiscoveredDevices] = useState<DiscoveredDevice[]>([]);
  const [isScanning, setIsScanning] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Start/stop discovery when dialog visibility changes
  useEffect(() => {
    let mounted = true;
    let discoveryCleanup: (() => void) | undefined;

    const startDiscovery = async () => {
      if (!instance) {
        console.debug('[DeviceDiscoveryDialog] Cannot start discovery - no instance available');
        return;
      }
      
      try {
        console.debug('[DeviceDiscoveryDialog] Starting device discovery process');
        setError(null);
        setIsScanning(true);
        setDiscoveredDevices([]);

        // Start device discovery
        const deviceManager = instance.deviceDiscovery;
        console.debug('[DeviceDiscoveryDialog] Device discovery config:', {
          discoveryEnabled: deviceSettings?.discoveryEnabled,
          discoveryPort: deviceSettings?.discoveryPort,
          autoConnect: deviceSettings?.autoConnect
        });

        await deviceManager.startDiscovery();
        console.debug('[DeviceDiscoveryDialog] Device discovery started successfully');

        // Subscribe to discovery events
        discoveryCleanup = deviceManager.onDeviceDiscovered.listen((device: Device) => {
          if (!mounted) {
            console.debug('[DeviceDiscoveryDialog] Ignoring discovered device - component unmounted');
            return;
          }
          
          console.debug('[DeviceDiscoveryDialog] Device discovered:', {
            deviceId: device.id,
            name: device.name,
            type: device.type,
            capabilities: device.capabilities,
            timestamp: new Date().toISOString()
          });

          setDiscoveredDevices(prev => {
            // Check if device already exists
            const exists = prev.some(d => d.id === device.id);
            if (exists) {
              console.debug('[DeviceDiscoveryDialog] Device already in list:', device.id);
              return prev;
            }
            
            // Add new device
            const newDevice = {
              id: device.id,
              name: device.name || t('unnamed'),
            };
            console.debug('[DeviceDiscoveryDialog] Adding new device to list:', newDevice);
            return [...prev, newDevice];
          });
        });

      } catch (err) {
        console.error('[DeviceDiscoveryDialog] Failed to start discovery:', {
          error: err instanceof Error ? err.message : err,
          stack: err instanceof Error ? err.stack : undefined,
          timestamp: new Date().toISOString()
        });
        if (mounted) {
          setError(t('errors.discoveryFailed'));
          setIsScanning(false);
        }
      }
    };

    const stopDiscovery = async () => {
      if (!instance) {
        console.debug('[DeviceDiscoveryDialog] Cannot stop discovery - no instance available');
        return;
      }
      
      try {
        console.debug('[DeviceDiscoveryDialog] Stopping device discovery process');
        const deviceManager = instance.deviceDiscovery;
        await deviceManager.stopDiscovery();
        console.debug('[DeviceDiscoveryDialog] Device discovery stopped successfully');
      } catch (err) {
        console.error('[DeviceDiscoveryDialog] Failed to stop discovery:', {
          error: err instanceof Error ? err.message : err,
          stack: err instanceof Error ? err.stack : undefined,
          timestamp: new Date().toISOString()
        });
      }

      // Cleanup discovery subscription
      if (discoveryCleanup) {
        console.debug('[DeviceDiscoveryDialog] Cleaning up discovery subscription');
        discoveryCleanup();
        discoveryCleanup = undefined;
      }

      if (mounted) {
        console.debug('[DeviceDiscoveryDialog] Resetting component state');
        setIsScanning(false);
        setDiscoveredDevices([]);
        setError(null);
      }
    };

    if (visible) {
      console.debug('[DeviceDiscoveryDialog] Dialog became visible - starting discovery');
      startDiscovery();
    } else {
      console.debug('[DeviceDiscoveryDialog] Dialog became hidden - stopping discovery');
      stopDiscovery();
    }

    return () => {
      console.debug('[DeviceDiscoveryDialog] Component cleanup');
      mounted = false;
      if (discoveryCleanup) {
        discoveryCleanup();
      }
    };
  }, [visible, instance, t, deviceSettings]);

  // Handle device pairing
  const handlePairDevice = useCallback(async (device: DiscoveredDevice) => {
    if (!instance || !device.id) {
      console.debug('[DeviceDiscoveryDialog] Cannot pair device - no instance or device ID');
      return;
    }

    try {
      console.debug('[DeviceDiscoveryDialog] Starting device pairing:', {
        deviceId: device.id,
        name: device.name
      });

      // Update local state to show pairing status
      setDiscoveredDevices(prev => prev.map(d => 
        d.id === device.id ? { ...d, isPairing: true } : d
      ));

      // Get my main identity
      console.debug('[DeviceDiscoveryDialog] Getting user identity');
      const me = await instance.leuteModel.me();
      if (!me) {
        throw new Error('User not found');
      }
      
      const mainIdentity = await me.mainIdentity();
      if (!mainIdentity) {
        throw new Error('Main identity not found');
      }
      console.debug('[DeviceDiscoveryDialog] Got user identity:', {
        id: mainIdentity
      });

      // Create IoM request for pairing
      console.debug('[DeviceDiscoveryDialog] Creating IoM pairing request:', {
        initiator: mainIdentity,
        deviceId: device.id
      });
      await instance.iom.requestManager.createIoMRequest(
        mainIdentity,  // Initiator
        mainIdentity,  // Main ID
        device.id as SHA256IdHash<Person>,  // Alternate ID
        'full'         // Full mode - both get private keys
      );
      console.debug('[DeviceDiscoveryDialog] IoM pairing request created successfully');

      // Remove from discovered devices list
      setDiscoveredDevices(prev => prev.filter(d => d.id !== device.id));
      console.debug('[DeviceDiscoveryDialog] Device removed from discovery list');

    } catch (error) {
      console.error('[DeviceDiscoveryDialog] Pairing failed:', {
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
        deviceId: device.id,
        timestamp: new Date().toISOString()
      });
      
      // Update local state to show error
      setDiscoveredDevices(prev => prev.map(d => 
        d.id === device.id ? { 
          ...d, 
          isPairing: false,
          pairingError: error instanceof Error ? error.message : 'Pairing failed'
        } : d
      ));
    }
  }, [instance]);

  // Handle retry
  const handleRetry = useCallback(() => {
    console.debug('[DeviceDiscoveryDialog] Retrying discovery');
    setError(null);
    setIsScanning(true);
    setDiscoveredDevices([]);
  }, []);

  const renderDeviceItem = useCallback((device: DiscoveredDevice) => (
    <List.Item
      key={device.id}
      title={device.name || t('unnamed')}
      description={device.id}
      right={props => (
        <View style={styles.itemRight}>
          {device.isPairing ? (
            <ActivityIndicator size="small" />
          ) : device.pairingError ? (
            <Text style={styles.error}>{device.pairingError}</Text>
          ) : (
            <Button 
              mode="contained-tonal"
              onPress={() => handlePairDevice(device)}
            >
              {t('pair')}
            </Button>
          )}
        </View>
      )}
    />
  ), [handlePairDevice, t]);

  return (
    <Dialog visible={visible} onDismiss={onDismiss} style={styles.dialog}>
      <Dialog.Title>{t('discovery.title')}</Dialog.Title>
      
      <Dialog.Content>
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
            <Button onPress={handleRetry}>{t('discovery.retry')}</Button>
          </View>
        ) : isScanning && discoveredDevices.length === 0 ? (
          <View style={styles.scanning}>
            <ActivityIndicator size="large" />
            <Text>{t('discovery.scanning')}</Text>
            {deviceSettings?.discoveryPort && (
              <Text style={styles.scanningDetails}>
                {t('discovery.scanning', {
                  port: deviceSettings.discoveryPort,
                  bytes: '...',
                  address: '...',
                  data: '...'
                })}
              </Text>
            )}
          </View>
        ) : discoveredDevices.length === 0 ? (
          <Text>{t('discovery.noDevices')}</Text>
        ) : (
          <ScrollView style={styles.deviceList}>
            {discoveredDevices.map(renderDeviceItem)}
          </ScrollView>
        )}
      </Dialog.Content>

      <Dialog.Actions>
        <Button onPress={onDismiss}>{t('close')}</Button>
      </Dialog.Actions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  dialog: {
    maxHeight: '80%',
  },
  scanning: {
    alignItems: 'center',
    gap: 16,
    padding: 24,
  },
  scanningDetails: {
    opacity: 0.7,
    textAlign: 'center',
  },
  deviceList: {
    maxHeight: 400,
  },
  itemRight: {
    justifyContent: 'center',
  },
  error: {
    alignItems: 'center',
    gap: 16,
    padding: 24,
  },
  errorText: {
    color: 'red',
    textAlign: 'center',
  },
}); 