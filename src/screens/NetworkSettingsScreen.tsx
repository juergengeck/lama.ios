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

import React, { useState, useEffect, useMemo } from 'react';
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
// Import QRCode for generating invitation QR codes
import QRCode from 'react-native-qrcode-svg';
// Import Expo Clipboard for copying invitation data (fixes TurboModule issue)
import * as Clipboard from 'expo-clipboard';
import { InviteManager } from '@src/models/contacts/InviteManager';
import { ModelService } from '@src/services/ModelService';
import type { SomeoneConnectionSummary } from '../types/someone';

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

interface NetworkSettingsScreenProps {
  initialTab?: 'discovery' | 'connection' | 'advanced' | 'diagnostics';
}

export const NetworkSettingsScreen: React.FC<NetworkSettingsScreenProps> = ({ initialTab = 'discovery' }) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'discovery' | 'connection' | 'advanced' | 'diagnostics'>(initialTab);
  const [diagnosticsResult, setDiagnosticsResult] = useState<any>(null);
  const router = useRouter();
  
  // Connection tab state
  const [invitationsExpanded, setInvitationsExpanded] = useState(true);
  const [internetOfMeExpanded, setInternetOfMeExpanded] = useState(true);
  const [internetOfPeopleExpanded, setInternetOfPeopleExpanded] = useState(true);
  const [invitationLink, setInvitationLink] = useState('');
  const [isProcessingInvitation, setIsProcessingInvitation] = useState(false);
  
  // Add Person invitation state
  const [isInvitePersonVisible, setIsInvitePersonVisible] = useState(false);
  const [inviteQRData, setInviteQRData] = useState<string | null>(null);
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [invitationType, setInvitationType] = useState<'person' | 'device'>('person');
  
  // QR Scanner state
  const [isQRScannerVisible, setIsQRScannerVisible] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const [cameraPermission, setCameraPermission] = useState<boolean>(true); // Simplify for now

  // Device discovery state - moved to top level to fix hooks violation
  const [discoveredDevices, setDiscoveredDevices] = useState<any[]>([]);
  
  // Current user Person ID state for IoM filtering - MOVED FROM renderConnectionTab to fix hooks violation
  const [myPersonId, setMyPersonId] = useState<string | null>(null);
  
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
    acceptInvitationFromUrl,
    connections: liveConnections,
    someoneConnections
  } = useNetworkSettings();
  
  // Use device settings for additional device-specific settings
  const { 
    deviceSettings,
    setDiscoveryPort,
    toggleAddOnlyConnectedDevices
  } = useDeviceSettings();
  
  // Get current user's Person ID for proper IoM filtering - MOVED FROM renderConnectionTab to fix hooks violation
  useEffect(() => {
    const getCurrentUserPersonId = async () => {
      try {
        const { ModelService } = await import('../services/ModelService');
        const appModel = ModelService.getModel();
        if (appModel?.leuteModel && typeof appModel.leuteModel.myMainIdentity === 'function') {
          const personId = await appModel.leuteModel.myMainIdentity();
          setMyPersonId(personId);
        }
      } catch (error) {
        console.warn('[NetworkSettings] Could not get current user Person ID:', error);
      }
    };
    
    getCurrentUserPersonId();
  }, []);
  
  // Local network diagnostics function  
  const runNetworkDiagnostics = () => {
    const networkSettingsService = require('../services/NetworkSettingsService').getNetworkSettingsService();
    return networkSettingsService.runNetworkDiagnostics?.() || { status: 'not available' };
  };
  
  // Process invitation URL
  const connectToInvitation = async (invitationUrl: string) => {
    const attemptId = `attempt_${Date.now()}`;
    console.log(`🔍 [${attemptId}] Starting invitation processing for URL:`, invitationUrl);
    console.log(`🔍 [${attemptId}] Setting processing state to true`);
    // Set processing state
    setIsProcessingInvitation(true);
    
    try {
      // Get the AppModel
      const { ModelService } = await import('../services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel) {
        throw new Error('AppModel not available');
      }

      if (!appModel.inviteManager) {
        throw new Error('InviteManager not available - app may not be fully initialized');
      }
      
      // Display a confirmation dialog first
      Alert.alert(
        'Connect to Person', 
        `Do you want to connect to this person?\n\nInvitation: ${invitationUrl.substring(0, 50)}...`,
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
                console.log('[NetworkSettings] Processing invitation via AppModel InviteManager');
                
                // Extract invitation from URL and connect - pass the URL parameter
                const invitation = InviteManager.extractInvitationFromHash(invitationUrl);
                if (!invitation) {
                  throw new Error('Failed to extract invitation data from URL');
                }
                
                console.log('[NetworkSettings] Successfully extracted invitation data:', {
                  hasToken: !!invitation.token,
                  hasPublicKey: !!invitation.publicKey,
                  hasUrl: !!invitation.url
                });
                
                // Connect using the extracted invitation
                await appModel.inviteManager!.connectUsingInvitation(invitation);
                
                console.log('[NetworkSettings] ✅ Successfully connected via invitation');
              } catch (error) {
                console.error('[NetworkSettings] Error processing invitation:', error);
                Alert.alert('Connection Error', 'Failed to establish connection. Please check the invitation link and try again.');
              } finally {
                setIsProcessingInvitation(false);
              }
            }
          }
        ]
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Error processing invitation:', errorMessage);
      Alert.alert('Invitation Error', errorMessage);
      setIsProcessingInvitation(false);
    }
  };
  
  // Generate person invitation
  const generatePersonInvitation = async () => {
    setIsGeneratingInvite(true);
    try {
      const { ModelService } = await import('../services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel || !appModel.leuteModel) {
        throw new Error('LeuteModel not available');
      }

      if (!appModel.inviteManager) {
        throw new Error('InviteManager not available - app may not be fully initialized');
      }
      
      // Generate invitation URL using AppModel's InviteManager
      const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
      setInviteQRData(inviteUrl);
      console.log('[NetworkSettings] Generated invitation URL for person');
      
    } catch (error) {
      console.error('[NetworkSettings] Failed to generate person invitation:', error);
      Alert.alert('Error', 'Failed to generate invitation. Please try again.');
    } finally {
      setIsGeneratingInvite(false);
    }
  };
  
  // Generate IOM (Instance of Mine) invitation for user's own devices
  const generateDeviceInvitation = async () => {
    setIsGeneratingInvite(true);
    try {
      const { ModelService } = await import('../services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel || !appModel.leuteModel) {
        throw new Error('LeuteModel not available');
      }

      if (!appModel.inviteManager) {
        throw new Error('InviteManager not available - app may not be fully initialized');
      }
      
      // Generate invitation URL for IOM (same user's devices)
      // Note: This uses the same invitation mechanism, but when the same user's device connects,
      // it will be treated as IOM (Instance of Mine) rather than IOP (Instance of Person)
      const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
      setInviteQRData(inviteUrl);
      console.log('[NetworkSettings] Generated IOM invitation URL for device pairing');
      
    } catch (error) {
      console.error('[NetworkSettings] Failed to generate device invitation:', error);
      Alert.alert('Error', 'Failed to generate device invitation. Please try again.');
    } finally {
      setIsGeneratingInvite(false);
    }
  };
  
  // Handle add person button press
  const handleAddPersonPress = () => {
    setInvitationType('person');
    setIsInvitePersonVisible(true);
    generatePersonInvitation();
  };
  
  // Handle add device button press (IOM invitation)
  const handleAddDevicePress = () => {
    setInvitationType('device');
    setIsInvitePersonVisible(true); // Reuse the same modal for consistency
    generateDeviceInvitation();
  };
  
  // Copy invitation data to clipboard
  const copyInvitationData = async () => {
    if (inviteQRData) {
      try {
        await Clipboard.setStringAsync(inviteQRData);
        // Silently copied - no popup alert
      } catch (error) {
        console.error('Failed to copy to clipboard:', error);
        Alert.alert('Error', 'Failed to copy invitation data.');
      }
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

  // Prepare discovered device data for rendering  
  const deviceConnections = useMemo(() => {
    return discoveredDevices.map((device: any) => ({
      id: device.id || Math.random().toString(),
      name: device.name || 'Unknown Device',
      type: device.type || 'Unknown Type',
      address: device.address || 'Unknown',
      port: device.port || '0',
      isConnected: false,
      connectionType: 'device'
    }));
  }, [discoveredDevices]);

  // Use raw someoneConnections without deduplication - if there are duplicates, we have a bug to fix
  const connections = someoneConnections;
  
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
  
  // Person Invitation Modal
  const renderPersonInvitationModal = () => {
    return (
      <Modal
        visible={isInvitePersonVisible}
        animationType="slide"
        onRequestClose={() => {
          setIsInvitePersonVisible(false);
          setInviteQRData(null);
        }}
      >
        <SafeAreaView style={styles.inviteModalContainer}>
          <View style={styles.inviteModalHeader}>
            <TouchableOpacity
              style={styles.inviteModalCloseButton}
              onPress={() => {
                setIsInvitePersonVisible(false);
                setInviteQRData(null);
              }}
            >
              <Ionicons name="close" size={28} color="#007aff" />
            </TouchableOpacity>
            <Text style={styles.inviteModalTitle}>
              {invitationType === 'person' ? 'Invite Person' : 'Add Device'}
            </Text>
          </View>
          
          <ScrollView style={styles.inviteModalContent}>
            <Text style={styles.inviteDescription}>
              {invitationType === 'person' 
                ? 'Share this QR code or invitation link with someone to add them to your network. They can scan the QR code or click the link to connect.'
                : 'Use this QR code or invitation link to add another device of yours to your network. Scan this with your other device or share the link to yourself.'
              }
            </Text>
            
            {isGeneratingInvite ? (
              <View style={styles.inviteLoadingContainer}>
                <ActivityIndicator size="large" color="#007aff" />
                <Text style={styles.inviteLoadingText}>Generating invitation...</Text>
              </View>
            ) : inviteQRData ? (
              <View style={styles.qrCodeContainer}>
                <QRCode
                  value={inviteQRData}
                  size={250}
                  color="#000"
                  backgroundColor="#fff"
                />
                <Text style={styles.inviteInstructions}>
                  {invitationType === 'person'
                    ? 'Have the person scan this QR code with their camera or QR scanner app'
                    : 'Scan this QR code with your other device or share the link to yourself'
                  }
                </Text>
                
                <View style={styles.buttonRow}>
                  <TouchableOpacity 
                    style={styles.regenerateButton}
                    onPress={invitationType === 'person' ? generatePersonInvitation : generateDeviceInvitation}
                  >
                    <Text style={styles.regenerateButtonText}>Generate New Code</Text>
                  </TouchableOpacity>
                  
                  <TouchableOpacity 
                    style={styles.copyButton}
                    onPress={copyInvitationData}
                  >
                    <Ionicons name="copy-outline" size={20} color="#fff" />
                    <Text style={styles.copyButtonText}>Copy</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.inviteErrorContainer}>
                <Text style={styles.inviteErrorText}>Failed to generate invitation code</Text>
                <TouchableOpacity 
                  style={styles.retryButton}
                  onPress={invitationType === 'person' ? generatePersonInvitation : generateDeviceInvitation}
                >
                  <Text style={styles.retryButtonText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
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
    type LiveConnection = any;
    
    // Separate connections by Person ID ownership, not transport type
    const iomConnections = liveConnections.filter((conn: LiveConnection) => {
      // IoM: My own devices/instances (same Person ID as me)
      return myPersonId && conn.remotePersonId === myPersonId;
    });

    const otherPeopleConnections = liveConnections.filter((conn: LiveConnection) => {
      // Other People: Different Person ID from mine
      return myPersonId && conn.remotePersonId && conn.remotePersonId !== myPersonId;
    });

    // Debug: Log connection details to understand the data structure
    console.log(`[NetworkSettings] Live connections breakdown:`, {
      total: liveConnections.length,
      myPersonId: myPersonId?.slice(0, 8) + '...',
      iomConnections: iomConnections.length,
      otherPeopleConnections: otherPeopleConnections.length
    });
    
    if (iomConnections.length > 0) {
      console.log(`[NetworkSettings] Sample IoM connection:`, iomConnections[0]);
      console.log(`[NetworkSettings] IoM connection properties:`, Object.keys(iomConnections[0]));
    }
    
    if (otherPeopleConnections.length > 0) {
      console.log(`[NetworkSettings] Sample other people connection:`, otherPeopleConnections[0]);
    }
    
    if (discoveredDevices.length > 0) {
      console.log(`[NetworkSettings] Sample discovered device:`, discoveredDevices[0]);
      console.log(`[NetworkSettings] Discovered device properties:`, Object.keys(discoveredDevices[0]));
    }

    // Prepare all IoM device connections for display (user's own devices)
    const allIoMConnections = [
      ...iomConnections.map((conn: any) => ({
        id: conn.id || Math.random().toString(),
        deviceName: (() => {
          // For IoM devices, show instance information to identify which of my devices this is
          if (conn.remoteInstanceId) {
            // If we have instance name, use it
            if (conn.instanceName) {
              return conn.instanceName;
            }
            // Otherwise show the instance ID
            return `Instance ${conn.remoteInstanceId.slice(0, 8)}...${conn.remoteInstanceId.slice(-8)}`;
          }
          // Fallback to any available identifier
          return conn.deviceName || conn.name || 'My Device';
        })(),
        deviceType: 'IoM Device',
        address: (() => {
          // Try to extract address from serverUrl if available
          if (conn.serverUrl || conn.url) {
            try {
              const url = new URL(conn.serverUrl || conn.url);
              return url.hostname;
            } catch {
              return conn.serverUrl || conn.url || 'Unknown';
            }
          }
          return conn.address || 'Unknown';
        })(),
        port: (() => {
          // Try to extract port from serverUrl if available
          if (conn.serverUrl || conn.url) {
            try {
              const url = new URL(conn.serverUrl || conn.url);
              return url.port || (url.protocol === 'wss:' ? '443' : '80');
            } catch {
              return '0';
            }
          }
          return conn.port?.toString() || '0';
        })(),
        isConnected: conn.isConnected || false,
        connectionType: 'iom',
        remoteInstanceId: conn.remoteInstanceId,
        transport: conn.serverUrl?.includes('wss://') ? 'relay' : 'direct'
      })),
      ...discoveredDevices.map((device: any) => ({
        id: device.id || Math.random().toString(),
        deviceName: device.name || 'Discovered Device',
        deviceType: device.type || 'Unknown Type',
        address: device.address || 'Unknown',
        port: device.port || '0',
        isConnected: false,
        connectionType: 'device',
        transport: 'discovery'
      }))
    ];

    // Create flat data structure for the single FlatList
    const flatListData = [
      // Invitations header
      { type: 'invitationHeader' },
      ...(invitationsExpanded ? [{ type: 'invitationForm' }] : []),
      
      // Internet of Me header
      { type: 'internetOfMeHeader' },
      ...(internetOfMeExpanded ? [
        { type: 'deviceTableHeader' },
        ...allIoMConnections.map(device => ({ type: 'deviceRow', data: device })),
        { type: 'devicePagination' },
        { type: 'deviceActions' }
      ] : []),
      
      // Other People header  
      { type: 'otherPeopleHeader' },
      ...(internetOfPeopleExpanded ? [
        { type: 'peopleTableHeader' },
        ...connections.map(connection => ({ type: 'personRow', data: connection })),
        { type: 'peoplePagination' },
        { type: 'peopleActions' }
      ] : []),
    ];

    const renderFlatListItem = ({ item }: { item: any }) => {
      switch (item.type) {
        case 'invitationHeader':
          return (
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
          );
          
        case 'invitationForm':
          return (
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
          );
          
        case 'internetOfMeHeader':
          return (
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
          );
          
        case 'deviceTableHeader':
          return (
            <View style={styles.tableHeader}>
              <Text style={styles.tableHeaderText}>Devices</Text>
              <Text style={styles.tableHeaderText}>Status</Text>
            </View>
          );
          
        case 'deviceRow':
          const device = item.data;
          return (
            <TouchableOpacity 
              style={styles.tableRow}
              onPress={() => {
                console.log(`[NetworkSettings] Navigating to device detail: ${device.id} (${device.deviceName})`);
                router.push(`/(screens)/device-detail/${device.id}`);
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceName}>
                  {device.deviceName || device.name || 'Unknown Device'}
                </Text>
                <Text style={styles.deviceDetails}>
                  {device.deviceType || device.type || 'Device'} • {device.address}:{device.port}
                </Text>
                <Text style={styles.personIdDetails}>
                  Device ID: {device.id.slice(0, 16)}...{device.id.slice(-16)} • Type: {device.connectionType}
                </Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <View style={[
                  styles.statusIndicator, 
                  { backgroundColor: device.isConnected ? '#4CAF50' : '#F44336' }
                ]} />
                <Ionicons 
                  name="chevron-forward" 
                  size={16} 
                  color="#757575" 
                  style={{ marginTop: 4 }}
                />
            </View>
            </TouchableOpacity>
          );
          
        case 'devicePagination':
          if (allIoMConnections.length === 0) {
            return (
              <View style={styles.emptyState}>
                <Text style={styles.emptyStateText}>0–0 of 0</Text>
              </View>
            );
          }
          return (
            <View style={styles.paginationRow}>
              <View style={styles.rowsPerPage}>
                <Text style={styles.paginationText}>Rows per page:</Text>
                <TouchableOpacity style={styles.rowsPerPageSelector}>
                  <Text style={styles.paginationText}>10</Text>
                  <Ionicons name="chevron-down" size={16} color="#757575" />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {allIoMConnections ? `${allIoMConnections.length} connection(s)` : 'Loading...'}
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
          );
          
        case 'deviceActions':
          return (
            <View style={styles.buttonContainer}>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={handleAddDevicePress}
              >
                <Text style={styles.addButtonText}>ADD DEVICE</Text>
              </TouchableOpacity>
            </View>
          );
          
        case 'otherPeopleHeader':
          return (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderText}>OTHER PEOPLE</Text>
              <TouchableOpacity onPress={() => setInternetOfPeopleExpanded(!internetOfPeopleExpanded)}>
                <Ionicons 
                  name={internetOfPeopleExpanded ? "chevron-up" : "chevron-down"} 
                  size={24} 
                  color="#007aff" 
                />
              </TouchableOpacity>
            </View>
          );
          
        case 'peopleTableHeader':
          return (
            <View style={styles.tableHeader}>
              <Text style={styles.tableHeaderText}>Person / Endpoint</Text>
              <Text style={styles.tableHeaderText}>Status</Text>
            </View>
          );
          
        case 'personRow':
          const connection = item.data;
          const personId = connection.someone.personId;
          const someoneId = connection.someone.someoneId;
          const displayName = connection.someone.displayName || 'Unknown Contact';
          
          return (
            <TouchableOpacity 
              style={styles.tableRow}
              onPress={() => {
                console.log(`[NetworkSettings] Navigating to Someone contact: ${someoneId} (Person: ${personId.slice(0, 8)}...)`);
                router.push(`/(screens)/contacts/someone/${someoneId}`);
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.personName}>
                  {displayName}
                </Text>
                <Text style={styles.personDetails}>
                  {connection.summary.activeConnections > 0 
                    ? `${connection.summary.activeConnections} connected, ${connection.summary.totalConnections - connection.summary.activeConnections} disconnected`
                    : 'Disconnected'} • {connection.connections[0]?.isInternetOfMe ? 'Direct Connection' : 'Communication Server'}
                </Text>
                <Text style={styles.personIdDetails}>
                  Person: {personId.slice(0, 8)}...{personId.slice(-8)} • Someone: {someoneId.slice(0, 8)}...{someoneId.slice(-8)}
                </Text>
              </View>
              <View style={{ alignItems: 'center' }}>
              <View style={[
                styles.statusIndicator, 
                { 
                  backgroundColor: connection.summary.activeConnections > 0 ? '#4CAF50' : '#F44336',
                  borderWidth: connection.summary.activeConnections > 0 && connection.summary.activeConnections < connection.summary.totalConnections ? 2 : 0,
                  borderColor: '#FF9800'
                }
              ]} />
                <Ionicons 
                  name="chevron-forward" 
                  size={16} 
                  color="#757575" 
                  style={{ marginTop: 4 }}
                />
            </View>
            </TouchableOpacity>
          );
          
        case 'peoplePagination':
          if (!connections || connections.length === 0) {
            return (
              <View style={styles.emptyState}>
                {isLoading ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={styles.emptyStateText}>No connections established.</Text>
                )}
              </View>
            );
          }
          return (
            <View style={styles.paginationRow}>
              <View style={styles.rowsPerPage}>
                <Text style={styles.paginationText}>Rows per page:</Text>
                <TouchableOpacity style={styles.rowsPerPageSelector}>
                  <Text style={styles.paginationText}>10</Text>
                  <Ionicons name="chevron-down" size={16} color="#757575" />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {connections ? `${connections.length} connection(s)` : 'Loading...'}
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
          );
          
        case 'peopleActions':
          return (
            <View style={styles.buttonContainer}>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={handleAddPersonPress}
              >
                <Text style={styles.addButtonText}>INVITE PERSON</Text>
              </TouchableOpacity>
            </View>
          );
          
        default:
          return null;
      }
    };

    return (
      <FlatList
        style={styles.tabContent}
        data={flatListData}
        keyExtractor={(item, index) => `${item.type}-${index}`}
        renderItem={renderFlatListItem}
        showsVerticalScrollIndicator={true}
        contentContainerStyle={{ paddingBottom: 20 }}
      />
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
      
      {/* Person Invitation Modal */}
      {renderPersonInvitationModal()}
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
    fontWeight: '500',
  },
  personIdDetails: {
    fontSize: 12,
    color: '#999999',
    marginTop: 2,
    fontFamily: 'monospace',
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

// Add invitation modal styles
const invitationModalStyles = StyleSheet.create({
  inviteModalContainer: {
    flex: 1,
    backgroundColor: '#f6f6f6',
  },
  inviteModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  inviteModalCloseButton: {
    padding: 8,
  },
  inviteModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginLeft: 16,
    color: '#000',
  },
  inviteModalContent: {
    flex: 1,
    padding: 16,
  },
  inviteDescription: {
    fontSize: 16,
    color: '#424242',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  inviteLoadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  inviteLoadingText: {
    fontSize: 16,
    color: '#757575',
    marginTop: 16,
  },
  qrCodeContainer: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    marginVertical: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  inviteInstructions: {
    fontSize: 14,
    color: '#757575',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
    lineHeight: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  regenerateButton: {
    backgroundColor: '#007aff',
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flex: 1,
    alignItems: 'center',
  },
  regenerateButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  copyButton: {
    backgroundColor: '#007aff',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  inviteErrorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  inviteErrorText: {
    fontSize: 16,
    color: '#F44336',
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#F44336',
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
});

// Combine all styles into one object
const styles = {
  ...commonStyles,
  ...connectionStyles,
  ...discoveryStyles,
  ...advancedStyles,
  ...qrScannerStyles,
  ...diagnosticsStyles,
  ...invitationModalStyles
};

export default NetworkSettingsScreen; 