import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { List, Switch, Text, TextInput, IconButton, useTheme, Divider, Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useDeviceSettings } from '@src/hooks/useDeviceSettings';
import type { ESP32DeviceSettings } from '@src/types/device';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { DeviceDiscoveryManager } from '@src/models/device/DeviceDiscoveryManager';
import { QuicModel } from '@src/models/quic/QuicModel';
import { navigateToUDPDiagnostic } from '../../navigation/add-udp-diagnostic';

/**
 * DeviceSettings component for managing device discovery and connected devices
 */
export function DeviceSettings() {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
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
  const [testingConnectivity, setTestingConnectivity] = useState(false);
  const [testResults, setTestResults] = useState<string[]>([]);
  const [isForceInitializing, setIsForceInitializing] = useState(false);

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

  // Test ESP32 connectivity
  const handleTestConnectivity = async () => {
    try {
      setTestingConnectivity(true);
      setTestResults([]);
      
      // Get the device discovery manager singleton
      const discoveryManager = DeviceDiscoveryManager.getInstance();
      
      // Try to get QuicModel instance
      let quicModel: QuicModel | null = null;
      try {
        // Import dynamically to avoid circular dependencies
        const { QuicModel } = require('@src/models/quic/QuicModel');
        if (QuicModel) {
          // Always use the singleton instance
          quicModel = QuicModel.getInstance();
        }
      } catch (error) {
        console.warn('[DeviceSettings] Failed to get QuicModel:', error);
      }
      
      // Log to both console and our local state
      const logMessage = (message: string) => {
        console.log(message);
        setTestResults(prev => [...prev, message]);
      };
      
      // Override console.log temporarily to capture diagnostic output
      const originalConsoleLog = console.log;
      const originalConsoleError = console.error;
      const originalConsoleWarn = console.warn;
      
      console.log = (...args) => {
        originalConsoleLog(...args);
        if (typeof args[0] === 'string' && 
            (args[0].includes('[DeviceDiscovery]') || 
             args[0].includes('[QuicModel]') || 
             args[0].includes('[UDPManager]'))) {
          setTestResults(prev => [...prev, args.join(' ')]);
        }
      };
      
      console.error = (...args) => {
        originalConsoleError(...args);
        if (typeof args[0] === 'string' && 
            (args[0].includes('[DeviceDiscovery]') || 
             args[0].includes('[QuicModel]') || 
             args[0].includes('[UDPManager]'))) {
          setTestResults(prev => [...prev, `❌ ERROR: ${args.join(' ')}`]);
        }
      };
      
      console.warn = (...args) => {
        originalConsoleWarn(...args);
        if (typeof args[0] === 'string' && 
            (args[0].includes('[DeviceDiscovery]') || 
             args[0].includes('[QuicModel]') || 
             args[0].includes('[UDPManager]'))) {
          setTestResults(prev => [...prev, `⚠️ WARNING: ${args.join(' ')}`]);
        }
      };
      
      // Run the test
      logMessage('🔍 Starting ESP32 connectivity test...');
      
      // Check for the UDPModule
      const { NativeModules } = require('react-native');
      if (!NativeModules.UDPModule) {
        logMessage('❌ CRITICAL ERROR: Native UDPModule is not available!');
        logMessage('UDP functionality will not work without the native module.');
        logMessage('The app may be using a mock implementation that does not actually send UDP packets.');
        logMessage('\nPossible causes:');
        logMessage('1. Native module not linked correctly');
        logMessage('2. Build/deployment issue with native modules');
        logMessage('3. Missing permissions on the device');
        
        // This is likely the main reason discovery isn't working
        logMessage('\n⚠️ ESP32 discovery WILL NOT WORK until this is fixed!');
      }

      // Check if discovery is enabled, if not, temporarily enable it for testing
      if (!deviceSettings?.discoveryEnabled) {
        logMessage('⚠️ Discovery is currently disabled');
        logMessage('👉 Enable discovery in settings to find devices');
      }
      
      // Check for devices
      const devices = getDevices ? getDevices() : [];
      const deviceCount = Array.isArray(devices) ? devices.length : Object.keys(devices).length;
      
      logMessage(`📱 Currently discovered devices: ${deviceCount}`);
      
      // Give some helpful diagnostic information
      logMessage('🌐 Checking network setup:');
      logMessage(`🔌 Discovery port: ${deviceSettings?.discoveryPort || 49497}`);
      logMessage(`🔄 Auto connect: ${deviceSettings?.autoConnect ? 'Enabled' : 'Disabled'}`);
      
      // Run advanced diagnostics if available
      if (discoveryManager && typeof discoveryManager.runAdvancedDiagnostics === 'function') {
        logMessage('\n🔬 Running advanced diagnostics...');
        try {
          const diagnosticResults = await discoveryManager.runAdvancedDiagnostics();
          
          // Log key diagnostic information
          logMessage(`\n📊 Diagnostic Results:`);
          logMessage(`- Discovery active: ${diagnosticResults.isDiscovering ? 'Yes' : 'No'}`);
          logMessage(`- QuicModel available: ${diagnosticResults.quicModelAvailable ? 'Yes' : 'No'}`);
          logMessage(`- Transport available: ${diagnosticResults.transportAvailable ? 'Yes' : 'No'}`);
          
          // Check if using mock implementation
          if (diagnosticResults.isMockImplementation) {
            logMessage('❌ CRITICAL: Using mock UDP implementation!');
            logMessage('The app is simulating UDP functionality but not actually sending packets.');
            logMessage('ESP32 device discovery will not work.');
          }
          
          // Log test results
          if (diagnosticResults.testsRun && diagnosticResults.testsRun.length > 0) {
            logMessage('\n🧪 Test Results:');
            diagnosticResults.testsRun.forEach((test: any) => {
              const status = test.passed ? '✅' : '❌';
              logMessage(`${status} ${test.test}: ${test.status || (test.passed ? 'Passed' : 'Failed')}`);
              if (test.error) {
                logMessage(`   Error: ${test.error}`);
              }
            });
          }
          
          // Log network info if available
          if (diagnosticResults.networkInfo) {
            logMessage('\n🌐 Network Information:');
            logMessage(`- Connected: ${diagnosticResults.networkInfo.isConnected ? 'Yes' : 'No'}`);
            logMessage(`- Connection type: ${diagnosticResults.networkInfo.type}`);
            if (diagnosticResults.networkInfo.details) {
              if (diagnosticResults.networkInfo.details.ipAddress) {
                logMessage(`- IP Address: ${diagnosticResults.networkInfo.details.ipAddress}`);
              }
              if (diagnosticResults.networkInfo.details.subnet) {
                logMessage(`- Subnet: ${diagnosticResults.networkInfo.details.subnet}`);
              }
            }
          }
        } catch (diagError) {
          logMessage(`❌ Error running advanced diagnostics: ${diagError instanceof Error ? diagError.message : String(diagError)}`);
        }
      }
      
      // Try to test broadcast capability
      if (quicModel && typeof quicModel.testBroadcast === 'function') {
        logMessage('\n📡 Testing broadcast capability...');
        try {
          const broadcastResult = await quicModel.testBroadcast();
          logMessage(`${broadcastResult ? '✅' : '❌'} Broadcast test ${broadcastResult ? 'succeeded' : 'failed'}`);
        } catch (broadcastError) {
          logMessage(`❌ Error testing broadcast: ${broadcastError instanceof Error ? broadcastError.message : String(broadcastError)}`);
        }
      }
      
      // Add info about how to ensure device discovery works
      logMessage('\n🔧 To improve device discovery:');
      logMessage('1. Make sure ESP32 devices are powered on');
      logMessage('2. Devices must be on the same network');
      logMessage('3. Check no firewalls are blocking UDP traffic on port 49497');
      logMessage('4. iOS devices need network permissions granted');
      logMessage('5. Try restarting the ESP32 device');
      logMessage('6. Ensure your device is broadcasting on the correct port (49497)');
      
      // Add diagnostic instructions at the end of the function
      logMessage('\n📱 Advanced Troubleshooting:');
      logMessage('1. Use the "Advanced UDP Diagnostics" button below');
      logMessage('2. In the diagnostic screen, tap "Start Listening"');
      logMessage('3. Tap "Send Test Broadcast" to test packet sending');
      logMessage('4. Tap "Check UDP Module" to verify socket status');
      logMessage('5. If no packets appear, the issue may be with:');
      logMessage('   - Network configuration (firewall, VPN, etc.)');
      logMessage('   - UDP module native implementation');
      logMessage('   - Device permissions or platform restrictions');
      
      // Restore original console functions
      console.log = originalConsoleLog;
      console.error = originalConsoleError;
      console.warn = originalConsoleWarn;
      
      setTestingConnectivity(false);
    } catch (error) {
      console.error('[DeviceSettings] Connectivity test error:', error);
      setTestResults(prev => [...prev, `❌ Error: ${error instanceof Error ? error.message : String(error)}`]);
      setTestingConnectivity(false);
    }
  };

  // Force initialization of QuicModel and DeviceDiscoveryManager
  const handleForceInitialization = async () => {
    try {
      setIsForceInitializing(true);
      setTestResults([]);
      
      const logMessage = (message: string) => {
        console.log(message);
        setTestResults(prev => [...prev, message]);
      };
      
      logMessage('🔄 Force initializing discovery components...');
      
      // Try to get and initialize QuicModel
      try {
        const { QuicModel } = require('@src/models/quic/QuicModel');
        if (QuicModel) {
          let quicModel = null;
          
          // Always use the singleton instance
          quicModel = QuicModel.getInstance();
          logMessage('✅ Using QuicModel singleton instance');
          
          // Initialize QuicModel
          if (quicModel && !quicModel.isInitialized()) {
            logMessage('🔄 Initializing QuicModel...');
            await quicModel.init();
            logMessage('✅ QuicModel initialized successfully');
          } else {
            logMessage('ℹ️ QuicModel was already initialized');
          }
          
          // Get DeviceDiscoveryManager and set QuicModel
          const discoveryManager = DeviceDiscoveryManager.getInstance();
          if (discoveryManager) {
            logMessage('🔄 Setting QuicModel in DeviceDiscoveryManager...');
            await discoveryManager.setQuicModel(quicModel);
            logMessage('✅ QuicModel set in DeviceDiscoveryManager');
            
            // Start discovery
            logMessage('🔄 Starting discovery...');
            await discoveryManager.startDiscovery();
            logMessage('✅ Discovery started successfully');
          } else {
            logMessage('❌ Failed to get DeviceDiscoveryManager instance');
          }
        } else {
          logMessage('❌ QuicModel not found');
        }
      } catch (error) {
        logMessage(`❌ Error during force initialization: ${error instanceof Error ? error.message : String(error)}`);
        console.error('[DeviceSettings] Force initialization error:', error);
      }
      
      setIsForceInitializing(false);
    } catch (error) {
      console.error('[DeviceSettings] Force initialization error:', error);
      setTestResults(prev => [...prev, `❌ Error: ${error instanceof Error ? error.message : String(error)}`]);
      setIsForceInitializing(false);
    }
  };

  // Render device list
  const renderDevices = () => {
    if (!deviceSettings || !getDevices || Object.keys(getDevices()).length === 0) {
      return (
        <Text style={themedStyles.emptyText}>
          {deviceSettings?.discoveryEnabled 
            ? t('settings.device.noDevicesWithDiscoveryEnabled', { defaultValue: 'No devices found. Make sure your ESP32 devices are powered on and connected to the same network.' })
            : t('settings.device.noDevicesWithDiscoveryDisabled', { defaultValue: 'No devices found. Enable device discovery to find nearby devices.' })}
        </Text>
      );
    }

    return Object.entries(getDevices()).map(([id, device]) => {
      // Cast device to any to access potential extended properties from DeviceDiscoveryManager
      const extendedDevice = device as any;
      
      return (
        <View key={id} style={themedStyles.deviceItem}>
          <List.Item
            title={device.name || id}
            description={
              <View style={styles.deviceDetails}>
                <Text style={styles.deviceId}>ID: {id.substring(0, 8)}...</Text>
                <Text style={styles.deviceLastSeen}>
                  Last seen: {device.lastConnected ? new Date(device.lastConnected).toLocaleString() : 'Never'}
                </Text>
                {extendedDevice?.address && (
                  <Text style={styles.deviceAddress}>
                    Address: {extendedDevice.address}:{extendedDevice.port || 'N/A'}
                  </Text>
                )}
                {extendedDevice?.capabilities && extendedDevice.capabilities.length > 0 && (
                  <Text style={styles.deviceCapabilities}>
                    Capabilities: {extendedDevice.capabilities.join(', ')}
                  </Text>
                )}
              </View>
            }
            left={props => <List.Icon {...props} icon="devices" />}
            right={props => (
              <View style={themedStyles.deviceControls}>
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
      );
    });
  };

  if (isLoading && !deviceSettings) {
    return (
      <View style={themedStyles.loadingOverlay}>
        <ActivityIndicator size="small" color={theme.colors.primary} />
        <Text style={{ marginTop: 8 }}>{t('settings.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={themedStyles.screenContainer}>
        <Text style={themedStyles.error}>{error}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={themedStyles.settingsSection || {padding: 16}}>
        <List.Section>
          <List.Subheader>{t('settings.device.discoverySettings')}</List.Subheader>
          
          <List.Item
            title={t('settings.device.discoveryEnabled')}
            description={t('settings.device.discoveryEnabledDesc')}
            right={() => (
              <Switch
                value={deviceSettings?.discoveryEnabled || false}
                onValueChange={toggleDiscovery}
                disabled={isLoading}
              />
            )}
          />
          
          <List.Item
            title={t('settings.device.autoConnect')}
            description={t('settings.device.autoConnectDesc')}
            right={() => (
              <Switch
                value={deviceSettings?.autoConnect || false}
                onValueChange={toggleAutoConnect}
                disabled={isLoading}
              />
            )}
          />
          
          <List.Item
            title={t('settings.device.addOnlyConnected')}
            description={t('settings.device.addOnlyConnectedDesc')}
            right={() => (
              <Switch
                value={deviceSettings?.addOnlyConnectedDevices || false}
                onValueChange={toggleAddOnlyConnectedDevices}
                disabled={isLoading}
              />
            )}
          />
          
          <View style={themedStyles.inputContainer || {marginBottom: 16}}>
            <Text style={themedStyles.inputLabel || {marginBottom: 8}}>{t('settings.device.discoveryPort')}</Text>
            <TextInput
              value={discoveryPort}
              onChangeText={setDiscoveryPortValue}
              onBlur={handleUpdateDiscoveryPort}
              keyboardType="number-pad"
              placeholder="1024-65535"
              error={!!portError}
              style={themedStyles.input || {width: '100%'}}
              disabled={isLoading}
            />
            {portError ? <Text style={themedStyles.error || {color: theme.colors.error}}>{portError}</Text> : null}
          </View>
          
          {/* ESP32 Connectivity Test Button */}
          <View style={styles.testContainer}>
            <Button 
              mode="contained" 
              onPress={handleTestConnectivity}
              loading={testingConnectivity}
              disabled={testingConnectivity || isLoading || isForceInitializing}
              style={styles.testButton}
            >
              {t('settings.device.testESP32Connectivity')}
            </Button>
            
            <Button 
              mode="outlined" 
              onPress={handleForceInitialization}
              loading={isForceInitializing}
              disabled={testingConnectivity || isLoading || isForceInitializing}
              style={[styles.testButton, { marginTop: 8 }]}
            >
              Force Initialize Discovery
            </Button>
            
            <Button 
              mode="outlined" 
              onPress={() => navigateToUDPDiagnostic()}
              disabled={testingConnectivity || isLoading || isForceInitializing}
              style={[styles.testButton, { marginTop: 8 }]}
            >
              Advanced UDP Diagnostics
            </Button>
            
            {testResults.length > 0 && (
              <View style={styles.testResults}>
                <Text style={styles.testResultsTitle}>{t('settings.device.testResults')}</Text>
                <ScrollView style={styles.testResultsScroll}>
                  {testResults.map((result, index) => (
                    <Text key={index} style={styles.testResultText}>
                      {result}
                    </Text>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        </List.Section>
      </View>
      
      <View style={themedStyles.settingsSection || {padding: 16}}>
        <List.Section>
          <List.Subheader>{t('settings.device.discoveredDevices')}</List.Subheader>
          {renderDevices()}
        </List.Section>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  testContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  testButton: {
    marginVertical: 8,
  },
  testResults: {
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
    maxHeight: 300,
  },
  testResultsTitle: {
    fontWeight: 'bold',
    marginBottom: 8,
  },
  testResultsScroll: {
    maxHeight: 250,
  },
  testResultText: {
    fontFamily: 'monospace',
    fontSize: 12,
    marginBottom: 4,
  },
  deviceDetails: {
    marginTop: 4,
  },
  deviceId: {
    fontSize: 12,
    opacity: 0.7,
  },
  deviceLastSeen: {
    fontSize: 12,
    opacity: 0.7,
  },
  deviceAddress: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 2,
  },
  deviceCapabilities: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 2,
  },
}); 