/**
 * Network Settings Screen
 * 
 * Provides a centralized place to manage all network-related settings:
 * - Device discovery
 * - Connection to leute.one
 * - Network connectivity options
 * 
 * Note: This component uses the updated expo-camera API (v16+) for SDK 50
 */

import React, { useState, useEffect, useCallback } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  ActivityIndicator,
  Alert,
  TextInput,
  FlatList,
  Modal,
  Platform,
  useWindowDimensions
} from 'react-native';
import { useDeviceSettings } from '../hooks/useDeviceSettings';
import { useNetworkSettings } from '../hooks/useNetworkSettings';
import { SettingsSection, SettingsSwitchEntry } from '../components/settings/SettingsSection';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
// Import camera components correctly for SDK 50
import CameraView from 'expo-camera/build/CameraView';
import type { BarcodeScanningResult } from 'expo-camera/build/Camera.types';
import { routes } from '../../app/routes';
import { TabView, TabBar } from 'react-native-tab-view';

/**
 * Network Settings Screen with tabbed interface
 */
export const NetworkSettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const paperTheme = useTheme();
  const layout = useWindowDimensions();
  
  // Tab navigation state
  const [index, setIndex] = useState(0);
  const [routes] = useState([
    { key: 'discovery', title: 'Discovery' },
    { key: 'connection', title: 'Connection' },
    { key: 'advanced', title: 'Advanced' },
  ]);
  
  // Connection tab state
  const [invitationsExpanded, setInvitationsExpanded] = useState(true);
  const [internetOfMeExpanded, setInternetOfMeExpanded] = useState(true);
  const [internetOfPeopleExpanded, setInternetOfPeopleExpanded] = useState(true);
  const [invitationLink, setInvitationLink] = useState('');
  const [isProcessingInvitation, setIsProcessingInvitation] = useState(false);
  
  // QR Scanner state
  const [isQRScannerVisible, setIsQRScannerVisible] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const [cameraPermission, setCameraPermission] = useState<boolean>(true); // Simplify for now
  
  const [diagnosticsResult, setDiagnosticsResult] = useState<any>(null);
  const router = useRouter();

  // Use our network settings hook
  const {
    leuteConnected,
    discoveryEnabled,
    autoConnectEnabled,
    isLoading,
    error,
    connectToLeute,
    disconnectFromLeute,
    toggleDiscovery,
    toggleAutoConnect,
    toggleLeuteConnectionsEnabled,
    runNetworkDiagnostics,
    connections: liveConnections
  } = useNetworkSettings();
  
  // Use device settings for additional device-specific settings
  const { 
    deviceSettings,
    setDiscoveryPort,
    toggleAddOnlyConnectedDevices
  } = useDeviceSettings();
  
  // Process and connect to invitation
  const connectToInvitation = async (invitationUrl: string) => {
    console.log('Connecting to invitation:', invitationUrl);
    
    // Set processing state
    setIsProcessingInvitation(true);
    
    // Parse the invitation URL
    try {
      // Extract the connection information from the URL
      // The format is: https://leute.dev.refinio.one/invites/inviteDevice/?invited=true/#{"token":"...","publicKey":"...","url":"..."}
      const hashIndex = invitationUrl.indexOf('#');
      if (hashIndex === -1) {
        throw new Error('Invalid invitation URL: missing connection data');
      }
      
      // Extract the JSON part from the URL (it's URL encoded)
      const jsonStr = decodeURIComponent(invitationUrl.substring(hashIndex + 1));
      console.log('Extracted JSON data:', jsonStr);
      
      // Parse the JSON data
      let connectionData;
      try {
        connectionData = JSON.parse(jsonStr);
        console.log('Parsed connection data:', connectionData);
      } catch (err) {
        throw new Error('Invalid invitation data format');
      }
      
      // Validate the required fields
      if (!connectionData.token || !connectionData.publicKey || !connectionData.url) {
        throw new Error('Missing required connection information');
      }
      
      // First display a confirmation dialog with the extracted data
      Alert.alert(
        'Connect Device', 
        `Do you want to connect to this device?\n\nServer: ${connectionData.url}\nToken: ${connectionData.token.substring(0, 8)}...`,
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setIsProcessingInvitation(false)
          },
          {
            text: 'Connect',
            onPress: async () => {
              try {
                // Import the connection module dynamically to avoid TypeScript errors
                const { ModelService } = await import('../services/ModelService');
                const appModel = ModelService.getModel();
                
                if (appModel && appModel.connections) {
                  console.log('Got connections model, attempting to connect');
                  
                  try {
                    // Store the connection token and URL in our app settings
                    // This uses our known working network settings hooks
                    console.log('Preparing to process connection invitation');
                    
                    // Configure connection settings properly without affecting discovery
                    try {
                      // Ensure ConnectionsModel is properly configured for connections
                      if (appModel.connections) {
                        // Enable new routes which is needed for connections to work properly
                        appModel.connections.newRoutesEnabled = true;
                        console.log('Enabled new routes in ConnectionsModel');
                      }
                      
                      // Make sure NetworkSettingsService is aware of connection state
                      const networkSettingsService = require('../services/NetworkSettingsService')
                        .getNetworkSettingsService();
                      
                      if (networkSettingsService) {
                        console.log('Synchronizing NetworkSettingsService state');
                        // Force state refresh to ensure proper state representation
                        await networkSettingsService.runNetworkDiagnostics();
                      }
                    } catch (settingsError) {
                      console.error('Error configuring connection settings:', settingsError);
                    }
                    
                    // Add direct connection attempt using the invitation URL
                    try {
                      // Initialize connection using LeuteConnectService for proper event handling
                      const { getLeuteConnectService } = await import('../services/LeuteConnectService');
                      const leuteConnectService = getLeuteConnectService();
                      
                      // First, try direct invitation acceptance using PairingService
                      console.log('Attempting to accept invitation from URL directly');
                      let invitationSuccess = false;
                      try {
                        invitationSuccess = await leuteConnectService.acceptInvitationFromUrl(invitationUrl);
                        if (invitationSuccess) {
                          console.log('Successfully initiated invitation acceptance via PairingService');
                          // No need to wait or connect again, PairingService initiated the connection.
                          // Status updates will come via events.
                        } else {
                          console.warn('acceptInvitationFromUrl returned false, connection might not establish.');
                        }
                      } catch (inviteError) {
                        console.error('Error accepting invitation directly:', inviteError);
                        // Decide how to proceed if initial acceptance fails
                        // Maybe try the fallback below, or alert the user?
                      }

                      // Show an alert indicating connection attempt has started
                      Alert.alert(
                        'Connection Initiated',
                        'Attempting to establish connection via invitation. Status will update automatically.'
                      );

                    } catch (error) {
                      console.error('Error in connection attempt:', error);
                      Alert.alert(
                        'Connection Error',
                        `Failed to initiate connection attempt: ${error instanceof Error ? error.message : 'Unknown error'}`
                      );
                      // Ensure state is reset on error
                      setIsProcessingInvitation(false);
                    } finally {
                      // Ensure processing state is always reset
                      setIsProcessingInvitation(false);
                    }
                  } catch (error) {
                    console.error('Error in connection attempt:', error);
                    Alert.alert('Connection Error', 'Failed to establish connection. Please try again.');
                    setIsProcessingInvitation(false);
                  }
                } else {
                  console.log('Connection model not available, using fallback approach');
                  // Just show a message that discovery is enabled
                  Alert.alert('Discovery Enabled', 'Device discovery is enabled. The device will appear in your list if it is detected.');
                }
              } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                console.error('Connection error:', errorMessage);
                Alert.alert('Connection Error', errorMessage);
                setIsProcessingInvitation(false);
              }
            }
          }
        ]
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Error parsing invitation:', errorMessage);
      Alert.alert('Invitation Error', errorMessage);
      setIsProcessingInvitation(false);
    }
  };
  
  // Handle QR scan result
  const handleBarCodeScanned = (result: BarcodeScanningResult) => {
    const { type, data } = result;
    setScanned(true);
    
    // Basic validation for invitation links
    if (data && (data.startsWith('https://') || data.startsWith('http://') || data.startsWith('refinio:'))) {
      setInvitationLink(data);
      setIsQRScannerVisible(false);
      
      // Auto-connect if the link format is valid
      Alert.alert(
        'Connection Invitation',
        `Connect to ${data}?`,
        [
          {
            text: 'Cancel',
            style: 'cancel'
          },
          {
            text: 'Connect',
            onPress: () => connectToInvitation(data)
          }
        ]
      );
    } else {
      setQrScanError('Invalid QR code format. Expected invitation URL.');
    }
  };
  
  // Handle connect button press
  const handleConnectPress = () => {
    if (invitationLink) {
      connectToInvitation(invitationLink);
    } else {
      Alert.alert('Error', 'Please enter an invitation link first');
    }
  };
  
  // Render QR scanner modal
  const renderQRScanner = () => {
    return (
      <Modal
        visible={isQRScannerVisible}
        onRequestClose={() => setIsQRScannerVisible(false)}
        animationType="slide"
      >
        <View style={{ flex: 1 }}>
          <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Button onPress={() => setIsQRScannerVisible(false)}>Cancel</Button>
            <Text style={{ fontSize: 18, fontWeight: '600' }}>Scan QR Code</Text>
            <View style={{ width: 70 }} />
          </View>
          
          {cameraPermission ? (
            <View style={{ flex: 1 }}>
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{
                  barcodeTypes: ['qr'],
                  onBarcodeScanned: scanned ? undefined : handleBarCodeScanned,
                }}
              />
              {qrScanError ? (
                <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, backgroundColor: 'rgba(255, 59, 48, 0.8)' }}>
                  <Text style={{ color: 'white', textAlign: 'center' }}>{qrScanError}</Text>
                </View>
              ) : null}
              {scanned && (
                <Button 
                  style={{ position: 'absolute', bottom: 32, alignSelf: 'center' }}
                  mode="contained"
                  onPress={() => setScanned(false)}
                >
                  Scan Again
                </Button>
              )}
            </View>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
              <Text style={{ fontSize: 18, marginBottom: 20, textAlign: 'center' }}>
                Camera permission is required to scan QR codes
              </Text>
              <Button mode="contained" onPress={() => setCameraPermission(true)}>
                Enable Camera
              </Button>
            </View>
          )}
        </View>
      </Modal>
    );
  };
  
  // Render discovery settings tab
  const renderDiscoveryTab = () => (
    <ScrollView style={styles.tabContent}>
      <SettingsSection title="Device Discovery">
        <SettingsSwitchEntry
          title="Enable Device Discovery"
          description="Allow discovery of ESP32 devices on your local network (same as main settings toggle)"
          value={discoveryEnabled}
          onValueChange={toggleDiscovery}
          disabled={isLoading}
        />
        
        <SettingsSwitchEntry
          title="Auto-Connect Devices"
          description="Automatically connect to discovered devices"
          value={autoConnectEnabled}
          onValueChange={toggleAutoConnect}
          disabled={isLoading}
        />
        
        <SettingsSwitchEntry
          title="Add Only Connected Devices" 
          description="Only add devices that are currently connected"
          value={deviceSettings?.addOnlyConnectedDevices || false}
          onValueChange={toggleAddOnlyConnectedDevices}
          disabled={isLoading}
        />
      </SettingsSection>
      
      <SettingsSection title="Discovery Port">
        <View style={styles.portContainer}>
          <Text style={styles.portValue}>Current port: {deviceSettings?.discoveryPort || 49497}</Text>
          <TouchableOpacity 
            style={styles.portButton}
            onPress={() => setDiscoveryPort(49497)}
            disabled={isLoading}
          >
            <Text style={styles.portButtonText}>Default (49497)</Text>
          </TouchableOpacity>
        </View>
      </SettingsSection>
    </ScrollView>
  );
  
  // Render connection settings tab
  const renderConnectionTab = () => {
    // Define type for live connection data item (should match ConnectionInfo)
    // Use 'any' for now if exact type is complex or unknown
    type LiveConnection = any;
    
    return (
      <ScrollView style={styles.tabContent}>
        {/* Invitation Panel */}
        <SettingsSection title="Connection Invitations">
          <View style={styles.invitationContainer}>
            <TextInput
              style={styles.invitationInput}
              placeholder="Enter invitation link"
              value={invitationLink}
              onChangeText={setInvitationLink}
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={[styles.connectButton, isProcessingInvitation && { opacity: 0.7 }]}
              onPress={handleConnectPress}
              disabled={isProcessingInvitation || !invitationLink}
            >
              {isProcessingInvitation ? (
                <ActivityIndicator size="small" />
              ) : (
                <Text style={styles.connectButtonText}>Connect</Text>
              )}
            </TouchableOpacity>
          </View>
          
          <TouchableOpacity
            style={styles.qrButton}
            onPress={() => {
              setScanned(false);
              setQrScanError(null);
              setIsQRScannerVisible(true);
            }}
          >
            <Text style={styles.qrButtonText}>Scan QR Code</Text>
          </TouchableOpacity>
        </SettingsSection>
        
        {/* Internet of Me Section */}
        <SettingsSection title="My Connections">
          <View style={styles.sectionContent}>
            <View style={styles.tableHeader}>
              <Text style={styles.tableHeaderText}>Device</Text>
              <Text style={styles.tableHeaderText}>Status</Text>
            </View>
            
            {liveConnections && liveConnections.length > 0 ? (
              <FlatList
                data={liveConnections}
                keyExtractor={(item: LiveConnection) => item.id || String(Math.random())}
                renderItem={({ item }: { item: LiveConnection }) => (
                  <View style={styles.connectionRow}>
                    <View style={styles.connectionInfo}>
                      <Text style={styles.connectionName}>{item.name || 'Unknown device'}</Text>
                      <Text style={styles.connectionDetail}>{item.id?.substring(0, 8) || 'No ID'}</Text>
                    </View>
                    <View style={styles.statusContainer}>
                      <View style={[
                        styles.statusIndicator,
                        { backgroundColor: item.isConnected ? '#4CD964' : '#FF3B30' }
                      ]} />
                      <Text style={styles.statusText}>
                        {item.isConnected ? 'Connected' : 'Disconnected'}
                      </Text>
                    </View>
                  </View>
                )}
              />
            ) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyText}>No active connections</Text>
              </View>
            )}
          </View>
        </SettingsSection>
        
        {/* Internet of People Section */}
        <SettingsSection title="People Connections">
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No connections established.</Text>
          </View>
        </SettingsSection>
      </ScrollView>
    );
  };
  
  // Render advanced settings tab
  const renderAdvancedTab = () => (
    <ScrollView style={styles.tabContent}>
      <SettingsSection title="Advanced Network Settings">
        <Text style={styles.advancedDescription}>
          These settings are for advanced users and may affect application stability.
        </Text>
        
        <TouchableOpacity 
          style={styles.diagnosticButton}
          onPress={() => {
            const result = runNetworkDiagnostics();
            setDiagnosticsResult(result);
          }}
        >
          <Text style={styles.diagnosticButtonText}>Run Network Diagnostics</Text>
        </TouchableOpacity>
      </SettingsSection>
      
      {diagnosticsResult && (
        <SettingsSection title="Diagnostics Result">
          {Object.entries(diagnosticsResult).map(([key, value]) => (
            <View key={key} style={styles.diagnosticItem}>
              <Text style={styles.diagnosticKey}>{key}:</Text>
              <Text style={styles.diagnosticValue}>{value?.toString()}</Text>
            </View>
          ))}
        </SettingsSection>
      )}
    </ScrollView>
  );
  
  // Render scene based on route
  const renderScene = ({ route }) => {
    switch (route.key) {
      case 'discovery':
        return renderDiscoveryTab();
      case 'connection':
        return renderConnectionTab();
      case 'advanced':
        return renderAdvancedTab();
      default:
        return null;
    }
  };
  
  return (
    <View style={styles.container}>
      <TabView
        navigationState={{ index, routes }}
        renderScene={renderScene}
        onIndexChange={setIndex}
        initialLayout={{ width: layout.width }}
        renderTabBar={props => (
          <TabBar
            {...props}
            style={{ backgroundColor: paperTheme.colors.surface }}
            indicatorStyle={{ backgroundColor: paperTheme.colors.primary }}
            activeColor={paperTheme.colors.primary}
            inactiveColor={paperTheme.colors.onSurfaceVariant}
            labelStyle={{ 
              textTransform: 'none',
              fontSize: 16,
              fontWeight: '500'
            }}
          />
        )}
      />
      
      {/* QR Scanner Modal */}
      {renderQRScanner()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f6f6f6',
  },
  tabContent: {
    flex: 1,
    paddingTop: 16,
  },
  // Discovery tab styles
  portContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  portValue: {
    fontSize: 16,
  },
  portButton: {
    backgroundColor: '#f5f5f5',
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  portButtonText: {
    color: '#007aff',
    fontWeight: '500',
  },
  // Connection tab styles
  invitationContainer: {
    flexDirection: 'row',
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  invitationInput: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    paddingVertical: 8,
    marginRight: 12,
    fontSize: 16,
  },
  connectButton: {
    backgroundColor: '#f5f5f5',
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  connectButtonText: {
    color: '#007aff',
    fontWeight: '500',
  },
  qrButton: {
    borderWidth: 1,
    borderColor: '#007aff',
    borderRadius: 4,
    padding: 12,
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 16,
  },
  qrButtonText: {
    color: '#007aff',
    fontSize: 16,
    fontWeight: '500',
  },
  sectionContent: {
    marginBottom: 16,
  },
  tableHeader: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  tableHeaderText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    color: '#424242',
  },
  connectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  connectionInfo: {
    flex: 1,
  },
  connectionName: {
    fontSize: 16,
    fontWeight: '500',
  },
  connectionDetail: {
    fontSize: 14,
    color: '#757575',
    marginTop: 2,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 14,
    color: '#757575',
  },
  emptyState: {
    padding: 16,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  emptyText: {
    color: '#757575',
    fontSize: 16,
  },
  // Advanced tab styles
  advancedDescription: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#757575',
  },
  diagnosticButton: {
    backgroundColor: '#007aff',
    borderRadius: 4,
    padding: 12,
    margin: 16,
    alignItems: 'center',
  },
  diagnosticButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  diagnosticItem: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e0e0e0',
  },
  diagnosticKey: {
    flex: 1,
    fontWeight: '500',
  },
  diagnosticValue: {
    flex: 2,
  }
});

export default NetworkSettingsScreen; 