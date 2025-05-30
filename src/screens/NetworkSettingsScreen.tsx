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

import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  SafeAreaView,
  ActivityIndicator,
  Alert,
  TextInput,
  FlatList,
  Modal,
  Platform
} from 'react-native';
import { useDeviceSettings } from '../hooks/useDeviceSettings';
import { useNetworkSettings } from '../hooks/useNetworkSettings';
import { SettingsSection, SettingsSwitchEntry } from '../components/settings/SettingsSection';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
// Import camera components correctly for SDK 50
import CameraView from 'expo-camera/build/CameraView';
import type { BarcodeScanningResult } from 'expo-camera/build/Camera.types';
import { routes } from '../config/routes';
// Import UDP Diagnostic function
import { runUDPDiagnostic } from '../tools/UDPDiagnostic';

// Create a simple UDP diagnostics component
const UDPDiagnosticsComponent = ({ maxPackets = 100 }: { maxPackets?: number }) => {
  const [logs, setLogs] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  
  const startDiagnostics = async () => {
    if (isRunning) return;
    
    setIsRunning(true);
    setLogs((prev) => [...prev, "Starting UDP diagnostics..."]);
    
    try {
      const result = await runUDPDiagnostic({ timeout: 30000 });
      
      setLogs((prev) => [
        ...prev,
        `Diagnostics complete:`,
        `Success: ${result.success ? 'YES' : 'NO'}`,
        `Packets received: ${result.messagesReceived}`,
        `Errors: ${result.errors.length ? result.errors.join(', ') : 'None'}`,
        ...result.receivedPackets.map((p, i) => 
          `[${i+1}] From ${p.address}:${p.port} (${p.size} bytes)`
        ).slice(0, maxPackets)
      ].slice(-maxPackets));
    } catch (error) {
      setLogs((prev) => [...prev, `Error: ${error instanceof Error ? error.message : String(error)}`]);
    } finally {
      setIsRunning(false);
    }
  };
  
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 8 }}>
        <Button
          mode="contained"
          onPress={startDiagnostics}
          disabled={isRunning}
        >
          {isRunning ? 'Running...' : 'Start Diagnostics'}
        </Button>
        <Button
          mode="outlined"
          onPress={() => setLogs([])}
          disabled={isRunning || logs.length === 0}
        >
          Clear
        </Button>
      </View>
      <ScrollView style={{ flex: 1, padding: 10, backgroundColor: '#111' }}>
        {logs.length === 0 ? (
          <Text style={{ color: '#aaa', padding: 10 }}>
            Press "Start Diagnostics" to monitor UDP packets
          </Text>
        ) : (
          logs.map((log, index) => (
            <Text key={index} style={{ color: '#fff', fontSize: 12, fontFamily: 'monospace', marginBottom: 4 }}>
              {log}
            </Text>
          ))
        )}
      </ScrollView>
    </View>
  );
};

export const NetworkSettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'discovery' | 'connection' | 'advanced' | 'diagnostics'>('discovery');
  const [diagnosticsResult, setDiagnosticsResult] = useState<any>(null);
  const router = useRouter();
  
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

  // Device discovery state - moved to top level to fix hooks violation
  const [discoveredDevices, setDiscoveredDevices] = useState<any[]>([]);
  
  // Person name resolution cache - resolves SHA256IdHash to display names
  const [personNames, setPersonNames] = useState<Map<string, string>>(new Map());

  // Check and request permissions are implemented elsewhere in the app
  // This is a simplified implementation for the demo
  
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
    acceptInvitationFromUrl,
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
    const attemptId = `attempt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    console.log(`🔍 [${attemptId}] connectToInvitation CALLED with URL:`, invitationUrl);
    console.log(`🔍 [${attemptId}] Current processing state:`, isProcessingInvitation);
    
    // Check if already processing to prevent duplicates
    if (isProcessingInvitation) {
      console.warn(`🔍 [${attemptId}] DUPLICATE CALL DETECTED - already processing invitation, ignoring`);
      return;
    }
    
    console.log(`🔍 [${attemptId}] Setting processing state to true`);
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
                    
                    // Use the hook's acceptInvitationFromUrl method to avoid duplicate service calls
                    console.log('Attempting to accept invitation from URL via hook');
                    const invitationSuccess = await acceptInvitationFromUrl(invitationUrl);
                    
                    if (invitationSuccess) {
                      console.log('Successfully initiated invitation acceptance');
                      Alert.alert(
                        'Connection Initiated',
                        'Attempting to establish connection via invitation. Status will update automatically.'
                      );
                    } else {
                      console.warn('acceptInvitationFromUrl returned false, connection might not establish.');
                      Alert.alert(
                        'Connection Warning',
                        'Connection attempt initiated but success is uncertain. Please check connection status.'
                      );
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
      setQrScanError('Invalid invitation link format');
      setTimeout(() => {
        setScanned(false);
        setQrScanError(null);
      }, 2000);
    }
  };
  
  // Display error if present
  useEffect(() => {
    if (error) {
      Alert.alert('Network Error', error);
    }
  }, [error]);

  // Device discovery effects - moved to top level to fix hooks violation
  useEffect(() => {
    const loadDiscoveredDevices = async () => {
      try {
        const { ModelService } = await import('../services/ModelService');
        const appModel = ModelService.getModel();
        
        if (appModel?.deviceDiscoveryModel) {
          const devices = appModel.deviceDiscoveryModel.getDevices();
          setDiscoveredDevices(devices || []);
        }
      } catch (error) {
        console.error('[NetworkSettings] Error loading discovered devices:', error);
      }
    };
    
    loadDiscoveredDevices();
    
    // Set up device discovery listener if available
    const setupDeviceListener = async () => {
      try {
        const { ModelService } = await import('../services/ModelService');
        const appModel = ModelService.getModel();
        
        if (appModel?.deviceDiscoveryModel) {
          const listener = appModel.deviceDiscoveryModel.onDeviceDiscovered.listen((device) => {
            setDiscoveredDevices(prev => {
              const existing = prev.find(d => d.id === device.id);
              if (existing) {
                return prev.map(d => d.id === device.id ? device : d);
              } else {
                return [...prev, device];
              }
            });
          });
          
          return () => {
            if (typeof listener === 'function') {
              listener();
            }
          };
        }
      } catch (error) {
        console.error('[NetworkSettings] Error setting up device listener:', error);
      }
    };
    
    setupDeviceListener();
  }, []);

  // Effect to resolve person names from connection data
  useEffect(() => {
    const resolvePersonNames = async () => {
      try {
        const { ModelService } = await import('../services/ModelService');
        const appModel = ModelService.getModel();
        
        if (!appModel?.leuteModel) {
          console.log('[NetworkSettings] LeuteModel not available for name resolution');
          return;
        }
        
        // Get all unique person IDs from live connections
        const personIds = new Set<string>();
        liveConnections.forEach((conn: any) => {
          if (conn.remotePersonId && conn.remotePersonId !== 'unknown') {
            personIds.add(conn.remotePersonId);
          }
        });
        
        // Resolve names for each person ID
        const newPersonNames = new Map<string, string>();
        
        for (const personId of personIds) {
          try {
            // Try to get Someone object for this person
            const someone = await appModel.leuteModel.getSomeone(personId);
            if (someone) {
              // Get the profile for this Someone
              const profiles = await appModel.leuteModel.getProfiles(someone.idHash);
              if (profiles && profiles.length > 0) {
                // Use the default profile (first one)
                const profile = profiles[0];
                
                // Extract display name from profile
                let displayName = 'Unknown Person';
                
                // Try to get name from profile data
                if (profile.personDescriptions && profile.personDescriptions.length > 0) {
                  const nameDesc = profile.personDescriptions.find((desc: any) => 
                    desc.name || desc.displayName || desc.givenName || desc.familyName
                  );
                  if (nameDesc) {
                    displayName = nameDesc.name || nameDesc.displayName || 
                      `${nameDesc.givenName || ''} ${nameDesc.familyName || ''}`.trim() ||
                      'Connected Person';
                  }
                }
                
                // Fallback: try to get name from Someone object itself
                if (displayName === 'Unknown Person' && someone.name) {
                  displayName = someone.name;
                }
                
                // Final fallback: use truncated person ID but make it friendly
                if (displayName === 'Unknown Person') {
                  displayName = `Person ${personId.substring(0, 8)}`;
                }
                
                newPersonNames.set(personId, displayName);
                console.log(`[NetworkSettings] Resolved person ${personId.substring(0, 8)} → "${displayName}"`);
              } else {
                // No profile found, use friendly fallback
                newPersonNames.set(personId, `Person ${personId.substring(0, 8)}`);
              }
            } else {
              // No Someone object found, this person is not in our contacts
              newPersonNames.set(personId, `Unknown Person ${personId.substring(0, 8)}`);
            }
          } catch (error) {
            console.warn(`[NetworkSettings] Failed to resolve name for person ${personId}:`, error);
            // Use friendly fallback on error
            newPersonNames.set(personId, `Person ${personId.substring(0, 8)}`);
          }
        }
        
        // Update the person names cache
        setPersonNames(newPersonNames);
        console.log(`[NetworkSettings] Resolved ${newPersonNames.size} person names`);
        
      } catch (error) {
        console.error('[NetworkSettings] Error in name resolution:', error);
      }
    };
    
    // Only resolve names if we have connections
    if (liveConnections.length > 0) {
      resolvePersonNames();
    }
  }, [liveConnections]); // Re-run when connections change
  
  // Connect to invitation link action
  const handleConnectPress = () => {
    if (!invitationLink) {
      Alert.alert('Error', 'Please enter an invitation link');
      return;
    }
    
    if (connectToInvitation && typeof connectToInvitation === 'function') {
      connectToInvitation(invitationLink);
    } else {
      Alert.alert('Not Implemented', 'Connection functionality is not available');
    }
  };

  // QR Scanner Modal
  const renderQRScanner = () => {
    return (
      <Modal
        visible={isQRScannerVisible}
        animationType="slide"
        onRequestClose={() => setIsQRScannerVisible(false)}
      >
        <SafeAreaView style={styles.qrScannerContainer}>
          <View style={styles.qrScannerHeader}>
            <TouchableOpacity
              style={styles.qrScannerCloseButton}
              onPress={() => setIsQRScannerVisible(false)}
            >
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.qrScannerTitle}>Scan QR Code</Text>
          </View>
          
          <View style={styles.qrScannerCameraContainer}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['qr'],
              }}
              onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
            >
              <View style={styles.cameraOverlay}>
                <View style={styles.scannerTarget} />
              </View>
            </CameraView>
          </View>
        </SafeAreaView>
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
    
    // Separate connections by type for proper display
    const deviceConnections = liveConnections.filter((conn: LiveConnection) => {
      // Internet of Me: Direct QUIC/UDP connections (devices)
      // These typically have local IP addresses or are marked as device connections
      const serverUrl = conn.serverUrl || conn.url || '';
      const isWebSocketRelay = serverUrl.includes('wss://') || serverUrl.includes('ws://');
      const isDeviceConnection = !isWebSocketRelay && (
        conn.isDeviceConnection ||
        conn.connectionType === 'device' ||
        (serverUrl && (serverUrl.includes('192.168.') || serverUrl.includes('10.') || serverUrl.includes('127.')))
      );
      return isDeviceConnection;
    });
    
    // GROUP PEOPLE CONNECTIONS BY PERSON ID (content-addressed deduplication)
    // In one.core's content-addressed database, each person has a unique SHA256IdHash
    // Multiple connections to the same person should be grouped, not shown as duplicates
    const rawPeopleConnections = liveConnections.filter((conn: LiveConnection) => {
      // Internet of People: WebSocket relay connections (people)
      // These go through communication servers like comm10.dev.refinio.one
      const serverUrl = conn.serverUrl || conn.url || '';
      const isWebSocketRelay = serverUrl.includes('wss://') || serverUrl.includes('ws://');
      const hasRemotePersonId = !!conn.remotePersonId;
      return isWebSocketRelay || hasRemotePersonId;
    });

    // Deduplicate people connections by person ID
    const connectionsByPerson = new Map<string, LiveConnection[]>();
    
    rawPeopleConnections.forEach((conn: LiveConnection) => {
      const personId = conn.remotePersonId || 'unknown';
      if (!connectionsByPerson.has(personId)) {
        connectionsByPerson.set(personId, []);
      }
      connectionsByPerson.get(personId)!.push(conn);
    });

    // Create deduplicated connections with aggregated status AND RESOLVE NAMES
    const peopleConnections = Array.from(connectionsByPerson.entries()).map(([personId, connections]) => {
      // Find the best status: connected > partially connected > disconnected
      const connectedConnections = connections.filter(c => c.isConnected === true);
      const hasConnected = connectedConnections.length > 0;
      const hasDisconnected = connections.some(c => c.isConnected === false);
      
      // Use the most recent connected connection, or the first one if none are connected
      const primaryConnection = connectedConnections[0] || connections[0];
      
      return {
        ...primaryConnection,
        // Aggregate connection status
        isConnected: hasConnected,
        isPartiallyConnected: hasConnected && hasDisconnected,
        connectionCount: connections.length,
        allConnections: connections,
        // Enhanced display info
        personId: personId,
        statusSummary: hasConnected && hasDisconnected ? 
          `${connectedConnections.length} connected, ${connections.length - connectedConnections.length} disconnected` :
          hasConnected ? `${connections.length} connection(s)` : 'Disconnected',
        // RESOLVE DISPLAY NAME from cache
        displayName: personNames.get(personId) || `Person ${personId.substring(0, 8)}`
      };
    });

    // For Internet of Me, we use the discoveredDevices state that's managed at component level

    // Combine device connections from ConnectionsModel and DeviceDiscoveryModel
    const allDeviceConnections = [
      ...deviceConnections,
      ...discoveredDevices.map(device => ({
        id: device.id,
        deviceName: device.name || device.id,
        deviceType: device.type || 'Device',
        isConnected: device.hasValidCredential || false,
        address: device.address,
        port: device.port,
        lastSeen: device.lastSeen,
        connectionType: 'device'
      }))
    ];

    return (
      <ScrollView style={styles.tabContent}>
        {/* Invitations Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeaderText}>INVITATIONS</Text>
          <TouchableOpacity onPress={() => setInvitationsExpanded(!invitationsExpanded)}>
            <Ionicons 
              name={invitationsExpanded ? "chevron-up" : "chevron-down"} 
              size={24} 
              color="#007aff" 
            />
          </TouchableOpacity>
        </View>
        
        {invitationsExpanded && (
          <View style={styles.sectionCard}>
            <View style={styles.invitationContainer}>
              <TextInput
                style={styles.invitationInput}
                placeholder="Invitation link"
                value={invitationLink}
                onChangeText={setInvitationLink}
                editable={!isProcessingInvitation}
              />
              <TouchableOpacity 
                style={[styles.connectButton, isProcessingInvitation && styles.connectingButton]}
                disabled={!invitationLink || isProcessingInvitation || isLoading}
                onPress={handleConnectPress}
              >
                {isProcessingInvitation ? (
                  <ActivityIndicator size="small" color="#007aff" />
                ) : (
                <Text style={styles.connectButtonText}>CONNECT</Text>
                )}
              </TouchableOpacity>
            </View>
            
            {isProcessingInvitation && (
              <Text style={styles.statusText}>Processing invitation, please wait...</Text>
            )}
            
            <TouchableOpacity 
              style={styles.qrButton}
              onPress={() => setIsQRScannerVisible(true)}
              disabled={isProcessingInvitation}
            >
              <Text style={[styles.qrButtonText, isProcessingInvitation && styles.disabledText]}>QR-SCANNER</Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Internet of Me Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeaderText}>INTERNET OF ME</Text>
          <TouchableOpacity onPress={() => setInternetOfMeExpanded(!internetOfMeExpanded)}>
            <Ionicons 
              name={internetOfMeExpanded ? "chevron-up" : "chevron-down"} 
              size={24} 
              color="#007aff" 
            />
          </TouchableOpacity>
        </View>
        
        {internetOfMeExpanded && (
          <>
            <View style={styles.tableHeader}>
              <Text style={styles.tableHeaderText}>Devices</Text>
              <Text style={styles.tableHeaderText}>Status</Text>
            </View>
            
            {allDeviceConnections.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyStateText}>0–0 of 0</Text>
              </View>
            ) : (
              <FlatList
                data={allDeviceConnections}
                keyExtractor={(item) => item.id || item.url || Math.random().toString()}
                                  renderItem={({ item }) => (
                    <View style={styles.tableRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.deviceName}>
                          {item.deviceName || item.name || 'Unknown Device'}
                        </Text>
                        <Text style={styles.deviceDetails}>
                          {item.deviceType || item.type || 'Device'} • {item.address}:{item.port}
                        </Text>
                      </View>
                      <View style={[styles.statusIndicator, { backgroundColor: item.isConnected ? '#4CAF50' : '#F44336' }]} />
                    </View>
                  )}
              />
            )}
            
            <View style={styles.paginationRow}>
              <View style={styles.rowsPerPage}>
                <Text style={styles.paginationText}>Rows per page:</Text>
                <TouchableOpacity style={styles.rowsPerPageSelector}>
                  <Text style={styles.paginationText}>10</Text>
                  <Ionicons name="chevron-down" size={16} color="#757575" />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {allDeviceConnections ? `${allDeviceConnections.length} connection(s)` : 'Loading...'}
              </Text>
              
              <View style={styles.paginationControls}>
                <TouchableOpacity disabled={true}>
                  <Ionicons name="chevron-back" size={24} color="#D0D0D0" />
                </TouchableOpacity>
                <TouchableOpacity disabled={true}>
                  <Ionicons name="chevron-forward" size={24} color="#D0D0D0" />
                </TouchableOpacity>
              </View>
            </View>
            
            <View style={styles.buttonContainer}>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={() => router.push(routes.screens.deviceList)}
              >
                <Text style={styles.addButtonText}>MANAGE DEVICES</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        
        {/* Internet of People Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeaderText}>INTERNET OF PEOPLE</Text>
          <TouchableOpacity onPress={() => setInternetOfPeopleExpanded(!internetOfPeopleExpanded)}>
            <Ionicons 
              name={internetOfPeopleExpanded ? "chevron-up" : "chevron-down"} 
              size={24} 
              color="#007aff" 
            />
          </TouchableOpacity>
        </View>
        
        {internetOfPeopleExpanded && (
          <>
            <View style={styles.tableHeader}>
              <Text style={styles.tableHeaderText}>Person / Endpoint</Text>
              <Text style={styles.tableHeaderText}>Status</Text>
            </View>
            
            {(peopleConnections && peopleConnections.length > 0) ? (
              peopleConnections.map((connection: LiveConnection) => (
                <View key={connection.personId || connection.id || Math.random()} style={styles.tableRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.personName}>
                      {connection.displayName || 'Unknown Person'}
                    </Text>
                    <Text style={styles.personDetails}>
                      {connection.statusSummary} • via {connection.serverUrl || connection.url || 'Unknown Server'}
                    </Text>
                  </View>
                  <View style={[
                    styles.statusIndicator, 
                    { 
                      backgroundColor: connection.isConnected ? '#4CAF50' : '#F44336',
                      borderWidth: connection.isPartiallyConnected ? 2 : 0,
                      borderColor: '#FF9800'
                    }
                  ]} />
                </View>
              ))
            ) : (
              <View style={styles.emptyState}>
                {isLoading ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={styles.emptyStateText}>No connections established.</Text>
                )}
              </View>
            )}
            
            <View style={styles.paginationRow}>
              <View style={styles.rowsPerPage}>
                <Text style={styles.paginationText}>Rows per page:</Text>
                <TouchableOpacity style={styles.rowsPerPageSelector}>
                  <Text style={styles.paginationText}>10</Text>
                  <Ionicons name="chevron-down" size={16} color="#757575" />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {peopleConnections ? `${peopleConnections.length} connection(s)` : 'Loading...'}
              </Text>
              
              <View style={styles.paginationControls}>
                <TouchableOpacity>
                  <Ionicons name="chevron-back" size={24} color="#757575" />
                </TouchableOpacity>
                <TouchableOpacity>
                  <Ionicons name="chevron-forward" size={24} color="#757575" />
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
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
  
  // Render diagnostics tab
  const renderDiagnosticsTab = () => (
    <ScrollView style={styles.tabContent}>
      <SettingsSection title="UDP Packet Monitor">
        <View style={styles.diagnosticsContainer}>
          <Text style={styles.sectionSubtitle}>
            Monitor raw UDP packets to diagnose network discovery issues
          </Text>
          <View style={styles.diagnosticsWrapper}>
            <UDPDiagnosticsComponent maxPackets={100} />
          </View>
        </View>
      </SettingsSection>
    </ScrollView>
  );
  
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.navigationArea}>
        {/* Back button */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 20 }}
          >
            <Ionicons name="chevron-back" size={24} color="#007aff" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
        </View>
        
        {/* Tabs */}
        <View style={styles.tabBar}>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'discovery' && styles.activeTab]}
            onPress={() => setActiveTab('discovery')}
          >
            <Text style={[styles.tabText, activeTab === 'discovery' && styles.activeTabText]}>
              Discovery
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'connection' && styles.activeTab]}
            onPress={() => setActiveTab('connection')}
          >
            <Text style={[styles.tabText, activeTab === 'connection' && styles.activeTabText]}>
              Connection
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'advanced' && styles.activeTab]}
            onPress={() => setActiveTab('advanced')}
          >
            <Text style={[styles.tabText, activeTab === 'advanced' && styles.activeTabText]}>
              Advanced
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'diagnostics' && styles.activeTab]}
            onPress={() => setActiveTab('diagnostics')}
          >
            <Text style={[styles.tabText, activeTab === 'diagnostics' && styles.activeTabText]}>
              Diagnostics
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      
      {/* Tab Content */}
      {activeTab === 'discovery' && renderDiscoveryTab()}
      {activeTab === 'connection' && renderConnectionTab()}
      {activeTab === 'advanced' && renderAdvancedTab()}
      {activeTab === 'diagnostics' && renderDiagnosticsTab()}
      
      {/* QR Scanner Modal */}
      {renderQRScanner()}
    </SafeAreaView>
  );
};

// Split the StyleSheet to avoid duplicate property names
const commonStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f6f6f6',
  },
  navigationArea: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: '#fff',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  backButtonText: {
    fontSize: 17,
    color: '#007aff',
    fontWeight: '400',
    marginLeft: 2,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#007aff',
  },
  tabText: {
    fontSize: 16,
    color: '#8e8e93',
  },
  activeTabText: {
    color: '#007aff',
    fontWeight: '500',
  },
  tabContent: {
    flex: 1,
    paddingTop: 16,
  },
  // Original status indicator
  statusIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
});

// Connection tab specific styles
const connectionStyles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f6f6f6',
  },
  sectionHeaderText: {
    fontSize: 17,
    fontWeight: '500',
    color: '#007aff',
  },
  sectionCard: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    margin: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  invitationContainer: {
    flexDirection: 'row',
    marginBottom: 16,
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
  },
  qrButtonText: {
    color: '#007aff',
    fontSize: 16,
    fontWeight: '500',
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
  emptyState: {
    padding: 16,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  emptyStateText: {
    color: '#757575',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  deviceName: {
    fontSize: 16,
    fontWeight: '500',
  },
  deviceDetails: {
    fontSize: 14,
    color: '#757575',
    marginTop: 2,
  },
  personName: {
    fontSize: 16,
    fontWeight: '500',
  },
  personDetails: {
    fontSize: 14,
    color: '#757575',
    marginTop: 2,
  },
  addToIoMButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  paginationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
  },
  rowsPerPage: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowsPerPageSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  paginationText: {
    color: '#757575',
    fontSize: 14,
  },
  paginationControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  buttonContainer: {
    padding: 16,
    alignItems: 'flex-end',
    backgroundColor: '#fff',
  },
  addButton: {
    borderWidth: 1,
    borderColor: '#007aff',
    borderRadius: 4,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  addButtonText: {
    color: '#007aff',
    fontWeight: '500',
    fontSize: 15,
  },
  connectingButton: {
    backgroundColor: '#f0f0f0',
    opacity: 0.8,
  },
  statusText: {
    color: '#007aff',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 16,
  },
  disabledText: {
    opacity: 0.5,
  },
});

// Discovery tab styles
const discoveryStyles = StyleSheet.create({
  portContainer: {
    padding: 16,
  },
  portValue: {
    fontSize: 15,
    color: '#6d6d72',
    marginBottom: 12,
  },
  portButton: {
    backgroundColor: '#e9e9eb',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  portButtonText: {
    fontSize: 15,
    color: '#007aff',
    fontWeight: '500',
  }
});

// Advanced tab styles
const advancedStyles = StyleSheet.create({
  advancedDescription: {
    fontSize: 15,
    color: '#6d6d72',
    padding: 16,
    paddingBottom: 8,
  },
  diagnosticButton: {
    backgroundColor: '#e9e9eb',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    margin: 16,
    marginTop: 8,
  },
  diagnosticButtonText: {
    fontSize: 15,
    color: '#007aff',
    fontWeight: '500',
  },
  diagnosticItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    flexDirection: 'row',
  },
  diagnosticKey: {
    fontSize: 15,
    fontWeight: '500',
    marginRight: 8,
    width: 120,
  },
  diagnosticValue: {
    fontSize: 15,
    color: '#6d6d72',
    flex: 1,
  }
});

// QR Scanner styles
const qrScannerStyles = StyleSheet.create({
  qrScannerContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  qrScannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#000',
  },
  qrScannerCloseButton: {
    padding: 8,
  },
  qrScannerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginLeft: 16,
  },
  qrScannerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qrScannerLoadingText: {
    color: '#fff',
    marginTop: 16,
  },
  qrScannerError: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  qrScannerErrorText: {
    color: '#fff',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
  qrScannerRetryButton: {
    backgroundColor: '#007aff',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  qrScannerRetryButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  qrScannerCameraContainer: {
    flex: 1,
    position: 'relative',
  },
  camera: {
    ...StyleSheet.absoluteFillObject,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  scannerTarget: {
    width: 250,
    height: 250,
    borderWidth: 2,
    borderColor: '#fff',
    backgroundColor: 'transparent',
  },
  scannerContainer: {
    flex: 1,
    position: 'relative',
  },
  cameraContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

// Add diagnostics tab styles
const diagnosticsStyles = StyleSheet.create({
  diagnosticsContainer: {
    padding: 16,
  },
  sectionSubtitle: {
    fontSize: 15,
    color: '#6d6d72',
    marginBottom: 12,
  },
  diagnosticsWrapper: {
    height: 500, // Fixed height for the diagnostics component
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    marginTop: 10,
    overflow: 'hidden',
  }
});

// Combine all styles into one object
const styles = {
  ...commonStyles,
  ...connectionStyles,
  ...discoveryStyles,
  ...advancedStyles,
  ...qrScannerStyles,
  ...diagnosticsStyles
};

export default NetworkSettingsScreen; 