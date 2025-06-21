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
import { useTheme } from '../providers/app/AppTheme';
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
import { testEddaProcessingLogic } from '../utils/eddaProcessingTest';
import CommServerProtocolTestComponent from '../components/diagnostics/CommServerProtocolTestComponent';

// Create a simple UDP diagnostics component
const UDPDiagnosticsComponent = ({ maxPackets = 100 }: { maxPackets?: number }) => {
  const { theme } = useTheme();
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
      <ScrollView style={{ flex: 1, padding: 10, backgroundColor: theme.colors.surfaceVariant }}>
        {logs.length === 0 ? (
          <Text style={{ color: theme.colors.onSurfaceVariant, padding: 10 }}>
            Press "Start Diagnostics" to monitor UDP packets
          </Text>
        ) : (
          logs.map((log, index) => (
            <Text key={index} style={{ color: theme.colors.onSurface, fontSize: 12, fontFamily: 'monospace', marginBottom: 4 }}>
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
  const { theme, isDarkMode } = useTheme();
  const [activeTab, setActiveTab] = useState<'discovery' | 'connection' | 'advanced' | 'diagnostics'>(initialTab);
  const [diagnosticsResult, setDiagnosticsResult] = useState<any>(null);
  const router = useRouter();
  
  // Enhanced debugging for NetworkSettingsScreen initialization
  console.log('[NetworkSettings] 🔧 COMPONENT INITIALIZATION:');
  console.log('  - Initial tab:', initialTab);
  console.log('  - Active tab state:', activeTab);
  console.log('  - Component render timestamp:', new Date().toISOString());
  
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
  
  // Enhanced debugging for invitation state initialization
  console.log('[NetworkSettings] 🔧 INVITATION STATE INITIALIZED:');
  console.log('  - isInvitePersonVisible:', isInvitePersonVisible);
  console.log('  - inviteQRData:', inviteQRData ? 'has data' : 'null');
  console.log('  - isGeneratingInvite:', isGeneratingInvite);
  console.log('  - invitationType:', invitationType);
  
  // QR Scanner state
  const [isQRScannerVisible, setIsQRScannerVisible] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const [cameraPermission, setCameraPermission] = useState<boolean>(true); // Simplify for now

  // Device discovery state - moved to top level to fix hooks violation
  const [discoveredDevices, setDiscoveredDevices] = useState<any[]>([]);
  
  // Current user Person ID state for IoM filtering - MOVED FROM renderConnectionTab to fix hooks violation
  const [myPersonId, setMyPersonId] = useState<string | null>(null);
  
  // State for edda processing test
  const [isTestingEddaProcessing, setIsTestingEddaProcessing] = useState(false);
  
  // Check and request permissions are implemented elsewhere in the app
  // This is a simplified implementation for the demo
  
  // Use our network settings hook
  const {
    leuteConnected,
    discoveryEnabled,
    autoConnectEnabled,
    commServerUrl,
    isLoading,
    error,
    connectToLeute,
    disconnectFromLeute,
    toggleDiscovery,
    toggleAutoConnect,
    toggleLeuteConnectionsEnabled,
    updateCommServerUrl,
    resetCommServerUrl,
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
  
  // State for CommServer URL editing
  const [editingCommServerUrl, setEditingCommServerUrl] = useState(false);
  const [tempCommServerUrl, setTempCommServerUrl] = useState(commServerUrl);

  // Create dynamic styles that use the theme
  const styles = useMemo(() => StyleSheet.create({
    // Common styles
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    tabContainer: {
      flexDirection: 'row',
      backgroundColor: theme.colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.outline,
    },
    tab: {
      flex: 1,
      paddingVertical: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activeTab: {
      borderBottomWidth: 2,
      borderBottomColor: theme.colors.primary,
    },
    tabText: {
      fontSize: 16,
      fontWeight: '500',
      color: theme.colors.onSurfaceVariant,
    },
    activeTabText: {
      color: theme.colors.primary,
      fontWeight: '600',
    },
    content: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    // Advanced tab styles
    advancedContainer: {
      padding: 16,
    },
    commServerSection: {
      backgroundColor: theme.colors.surface,
      borderRadius: 12,
      padding: 16,
      marginBottom: 16,
    },
    commServerTitle: {
      fontSize: 18,
      fontWeight: '600',
      color: theme.colors.onSurface,
      marginBottom: 8,
    },
    commServerDescription: {
      fontSize: 14,
      color: theme.colors.onSurfaceVariant,
      marginBottom: 16,
      lineHeight: 20,
    },
    urlContainer: {
      backgroundColor: theme.colors.surfaceVariant,
      borderRadius: 8,
      padding: 12,
      marginBottom: 12,
    },
    urlLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.onSurfaceVariant,
      marginBottom: 4,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    urlText: {
      fontSize: 14,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      color: theme.colors.onSurface,
      lineHeight: 20,
    },
    editContainer: {
      backgroundColor: theme.colors.surfaceVariant,
      borderRadius: 8,
      padding: 12,
      marginBottom: 12,
    },
    urlInput: {
      fontSize: 14,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      color: theme.colors.onSurface,
      borderWidth: 1,
      borderColor: theme.colors.outline,
      borderRadius: 6,
      padding: 8,
      backgroundColor: theme.colors.surface,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
    },
    editButton: {
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 80,
    },
    editButtonText: {
      color: theme.colors.onPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    saveButton: {
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      flex: 1,
    },
    saveButtonText: {
      color: theme.colors.onPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    cancelButton: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.outline,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      flex: 1,
    },
    cancelButtonText: {
      color: theme.colors.onSurface,
      fontSize: 14,
      fontWeight: '600',
    },
    resetButton: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.error,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 80,
    },
    resetButtonText: {
      color: theme.colors.error,
      fontSize: 14,
      fontWeight: '600',
    },
    // Diagnostics styles
    diagnosticsContainer: {
      padding: 16,
    },
    sectionSubtitle: {
      fontSize: 15,
      color: theme.colors.onSurfaceVariant,
      marginBottom: 12,
    },
    diagnosticsWrapper: {
      height: 500,
      backgroundColor: theme.colors.surfaceVariant,
      borderRadius: 8,
      marginTop: 10,
      overflow: 'hidden',
    },
    // Invitation modal styles
    inviteModalContainer: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    inviteModalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 16,
      backgroundColor: theme.colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.outline,
    },
    inviteModalCloseButton: {
      padding: 8,
    },
    inviteModalTitle: {
      fontSize: 18,
      fontWeight: '600',
      marginLeft: 16,
      color: theme.colors.onSurface,
    },
    inviteModalContent: {
      flex: 1,
      padding: 16,
      backgroundColor: theme.colors.background,
    },
    inviteDescription: {
      fontSize: 16,
      color: theme.colors.onSurfaceVariant,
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
      color: theme.colors.onSurfaceVariant,
      marginTop: 16,
    },
    qrCodeContainer: {
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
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
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
      marginTop: 16,
      marginBottom: 24,
      lineHeight: 20,
    },
    copyButton: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minWidth: 100,
    },
         copyButtonText: {
       color: theme.colors.primary,
       fontSize: 17,
       fontWeight: '400',
     },
     // QR Scanner styles
     qrScannerContainer: {
       flex: 1,
       backgroundColor: theme.colors.background,
     },
     qrScannerHeader: {
       flexDirection: 'row',
       alignItems: 'center',
       padding: 16,
       backgroundColor: theme.colors.surface,
       borderBottomWidth: 1,
       borderBottomColor: theme.colors.outline,
     },
     qrScannerCloseButton: {
       padding: 8,
     },
     qrScannerTitle: {
       fontSize: 18,
       fontWeight: '600',
       marginLeft: 16,
       color: theme.colors.onSurface,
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
     regenerateButton: {
       backgroundColor: 'transparent',
       borderWidth: 1,
       borderColor: theme.colors.primary,
       borderRadius: 8,
       paddingHorizontal: 20,
       paddingVertical: 14,
       flex: 1,
       alignItems: 'center',
       justifyContent: 'center',
     },
     regenerateButtonText: {
       color: theme.colors.primary,
       fontSize: 17,
       fontWeight: '400',
     },
     // Additional missing styles
     inviteErrorContainer: {
       alignItems: 'center',
       justifyContent: 'center',
       paddingVertical: 40,
     },
     inviteErrorText: {
       fontSize: 16,
       color: theme.colors.error,
       textAlign: 'center',
       marginBottom: 24,
     },
     retryButton: {
       backgroundColor: 'transparent',
       borderWidth: 1,
       borderColor: theme.colors.error,
       borderRadius: 8,
       paddingHorizontal: 20,
       paddingVertical: 14,
       alignItems: 'center',
       justifyContent: 'center',
     },
     retryButtonText: {
       color: theme.colors.error,
       fontSize: 17,
       fontWeight: '400',
     },
     tabContent: {
       flex: 1,
       backgroundColor: theme.colors.background,
     },
     portContainer: {
       flexDirection: 'row',
       alignItems: 'center',
       justifyContent: 'space-between',
       paddingVertical: 8,
     },
     portValue: {
       fontSize: 16,
       color: theme.colors.onSurface,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
     },
     portButton: {
       backgroundColor: theme.colors.primary,
       borderRadius: 6,
       paddingHorizontal: 12,
       paddingVertical: 6,
     },
     portButtonText: {
       color: theme.colors.onPrimary,
       fontSize: 14,
       fontWeight: '600',
     },
     sectionHeader: {
       fontSize: 18,
       fontWeight: '600',
       color: theme.colors.onSurface,
       marginBottom: 16,
     },
     sectionHeaderText: {
       fontSize: 18,
       fontWeight: '600',
       color: theme.colors.onSurface,
       marginBottom: 16,
     },
     sectionCard: {
       backgroundColor: theme.colors.surface,
       borderRadius: 12,
       padding: 16,
       marginBottom: 16,
     },
     invitationContainer: {
       flexDirection: 'row',
       alignItems: 'center',
       gap: 12,
       marginBottom: 16,
     },
     invitationInput: {
       flex: 1,
       borderWidth: 1,
       borderColor: theme.colors.outline,
       borderRadius: 8,
       padding: 12,
       fontSize: 16,
       color: theme.colors.onSurface,
       backgroundColor: theme.colors.surface,
     },
     connectButton: {
       backgroundColor: theme.colors.primary,
       borderRadius: 8,
       paddingHorizontal: 16,
       paddingVertical: 12,
       alignItems: 'center',
       justifyContent: 'center',
     },
     connectingButton: {
       backgroundColor: theme.colors.surfaceVariant,
       borderRadius: 8,
       paddingHorizontal: 16,
       paddingVertical: 12,
       alignItems: 'center',
       justifyContent: 'center',
     },
     connectButtonText: {
       color: theme.colors.onPrimary,
       fontSize: 16,
       fontWeight: '600',
     },
     statusText: {
       fontSize: 14,
       color: theme.colors.onSurfaceVariant,
       marginTop: 8,
     },
     qrButton: {
       backgroundColor: theme.colors.secondary,
       borderRadius: 8,
       paddingHorizontal: 16,
       paddingVertical: 12,
       alignItems: 'center',
       justifyContent: 'center',
       marginTop: 8,
     },
     qrButtonText: {
       color: theme.colors.onSecondary,
       fontSize: 16,
       fontWeight: '600',
     },
     disabledText: {
       color: theme.colors.onSurfaceVariant,
       fontSize: 14,
       fontStyle: 'italic',
     },
     tableHeader: {
       flexDirection: 'row',
       backgroundColor: theme.colors.surfaceVariant,
       paddingVertical: 12,
       paddingHorizontal: 16,
       borderTopLeftRadius: 8,
       borderTopRightRadius: 8,
     },
     tableHeaderText: {
       fontSize: 14,
       fontWeight: '600',
       color: theme.colors.onSurfaceVariant,
       flex: 1,
       textAlign: 'center',
     },
     tableRow: {
       flexDirection: 'row',
       backgroundColor: theme.colors.surface,
       paddingVertical: 12,
       paddingHorizontal: 16,
       borderBottomWidth: 1,
       borderBottomColor: theme.colors.outline,
       alignItems: 'center',
     },
     deviceName: {
       fontSize: 16,
       fontWeight: '600',
       color: theme.colors.onSurface,
       marginBottom: 4,
     },
     deviceDetails: {
       fontSize: 12,
       color: theme.colors.onSurfaceVariant,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
     },
     personIdDetails: {
       fontSize: 12,
       color: theme.colors.onSurfaceVariant,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
       marginTop: 2,
     },
     statusIndicator: {
       width: 12,
       height: 12,
       borderRadius: 6,
       marginLeft: 8,
     },
     emptyState: {
       alignItems: 'center',
       justifyContent: 'center',
       paddingVertical: 40,
       backgroundColor: theme.colors.surface,
       borderRadius: 8,
       marginTop: 16,
     },
     emptyStateText: {
       fontSize: 16,
       color: theme.colors.onSurfaceVariant,
       textAlign: 'center',
     },
     paginationRow: {
       flexDirection: 'row',
       justifyContent: 'space-between',
       alignItems: 'center',
       paddingVertical: 16,
       paddingHorizontal: 16,
       backgroundColor: theme.colors.surface,
       borderBottomLeftRadius: 8,
       borderBottomRightRadius: 8,
     },
     rowsPerPage: {
       flexDirection: 'row',
       alignItems: 'center',
       gap: 8,
     },
     paginationText: {
       fontSize: 14,
       color: theme.colors.onSurfaceVariant,
     },
     rowsPerPageSelector: {
       borderWidth: 1,
       borderColor: theme.colors.outline,
       borderRadius: 4,
       paddingHorizontal: 8,
       paddingVertical: 4,
       backgroundColor: theme.colors.surface,
     },
     paginationControls: {
       flexDirection: 'row',
       alignItems: 'center',
       gap: 16,
     },
     buttonContainer: {
       flexDirection: 'row',
       justifyContent: 'space-around',
       paddingVertical: 16,
       paddingHorizontal: 16,
       backgroundColor: theme.colors.surface,
       borderRadius: 8,
       marginTop: 16,
     },
     addButton: {
       backgroundColor: theme.colors.primary,
       borderRadius: 8,
       paddingHorizontal: 20,
       paddingVertical: 12,
       alignItems: 'center',
       justifyContent: 'center',
       flex: 1,
       marginHorizontal: 4,
     },
     addButtonText: {
       color: theme.colors.onPrimary,
       fontSize: 16,
       fontWeight: '600',
     },
     personName: {
       fontSize: 16,
       fontWeight: '600',
       color: theme.colors.onSurface,
       marginBottom: 4,
     },
     personDetails: {
       fontSize: 12,
       color: theme.colors.onSurfaceVariant,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
     },
     advancedDescription: {
       fontSize: 14,
       color: theme.colors.onSurfaceVariant,
       marginBottom: 16,
       lineHeight: 20,
     },
     commServerUrlContainer: {
       backgroundColor: theme.colors.surface,
       borderRadius: 12,
       padding: 16,
       marginBottom: 16,
     },
     settingLabel: {
       fontSize: 12,
       fontWeight: '600',
       color: theme.colors.onSurfaceVariant,
       marginBottom: 4,
       textTransform: 'uppercase',
       letterSpacing: 0.5,
     },
     urlEditContainer: {
       backgroundColor: theme.colors.surfaceVariant,
       borderRadius: 8,
       padding: 12,
       marginBottom: 12,
     },
     urlButtonContainer: {
       flexDirection: 'row',
       gap: 12,
     },
     urlButton: {
       backgroundColor: theme.colors.primary,
       borderRadius: 8,
       paddingHorizontal: 16,
       paddingVertical: 10,
       alignItems: 'center',
       justifyContent: 'center',
       minWidth: 80,
     },
     urlButtonText: {
       color: theme.colors.onPrimary,
       fontSize: 14,
       fontWeight: '600',
     },
     urlDisplayContainer: {
       backgroundColor: theme.colors.surfaceVariant,
       borderRadius: 8,
       padding: 12,
       marginBottom: 12,
     },
     urlDisplay: {
       fontSize: 14,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
       color: theme.colors.onSurface,
       lineHeight: 20,
     },
     diagnosticButton: {
       backgroundColor: theme.colors.secondary,
       borderRadius: 8,
       paddingHorizontal: 16,
       paddingVertical: 12,
       alignItems: 'center',
       justifyContent: 'center',
       marginVertical: 8,
     },
     diagnosticButtonText: {
       color: theme.colors.onSecondary,
       fontSize: 16,
       fontWeight: '600',
     },
     diagnosticItem: {
       flexDirection: 'row',
       justifyContent: 'space-between',
       paddingVertical: 8,
       paddingHorizontal: 16,
       backgroundColor: theme.colors.surface,
       borderBottomWidth: 1,
       borderBottomColor: theme.colors.outline,
     },
     diagnosticKey: {
       fontSize: 14,
       fontWeight: '600',
       color: theme.colors.onSurface,
       flex: 1,
     },
     diagnosticValue: {
       fontSize: 14,
       color: theme.colors.onSurfaceVariant,
       fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
       flex: 2,
       textAlign: 'right',
     },
     navigationArea: {
       flex: 1,
       backgroundColor: theme.colors.background,
     },
     header: {
       flexDirection: 'row',
       alignItems: 'center',
       padding: 16,
       backgroundColor: theme.colors.surface,
       borderBottomWidth: 1,
       borderBottomColor: theme.colors.outline,
     },
     backButton: {
       padding: 8,
       marginRight: 8,
     },
     backButtonText: {
       fontSize: 16,
       color: theme.colors.primary,
       fontWeight: '600',
     },
     tabBar: {
       flexDirection: 'row',
       backgroundColor: theme.colors.surface,
       borderBottomWidth: 1,
       borderBottomColor: theme.colors.outline,
     },
   }), [theme]);
  
  // Sync temp URL when actual URL changes
  useEffect(() => {
    setTempCommServerUrl(commServerUrl);
  }, [commServerUrl]);
  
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
  
  // Run invitation compatibility test
  const runInvitationTest = async () => {
    console.log('[NetworkSettings] Running invitation compatibility test...');
    try {
      const { runInvitationCompatibilityTest } = await import('../utils/invitationTesting');
      await runInvitationCompatibilityTest();
    } catch (error) {
      console.error('[NetworkSettings] Invitation test failed:', error);
    }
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
                
                // Connect using the proper invitation URL acceptance method
                // This uses NetworkSettingsService which handles the correct flow for incoming invitations
                await appModel.inviteManager!.acceptInvitationFromUrl(invitationUrl);
                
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
      
      // ✅ UNIFIED: Using the single authoritative invitation creation method
      const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
      
      // Enhanced debugging for generation
      console.log('[NetworkSettings] 🔍 PERSON INVITATION GENERATION:');
      console.log('  - Generated URL length:', inviteUrl.length);
      console.log('  - Generated URL starts with:', inviteUrl.substring(0, 50));
      console.log('  - Generated URL ends with:', inviteUrl.substring(inviteUrl.length - 50));
      console.log('  - Contains edda.one:', inviteUrl.includes('edda.one') ? '✅ YES' : '❌ NO');
      console.log('  - Contains hash (#):', inviteUrl.includes('#'));
      console.log('  - Full generated URL:', inviteUrl);
      
      setInviteQRData(inviteUrl);
      console.log('[NetworkSettings] Generated invitation URL for person successfully');
      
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
      
      // ✅ UNIFIED: Using the single authoritative invitation creation method for IOM
      // Note: This uses the same invitation mechanism, but when the same user's device connects,
      // it will be treated as IOM (Instance of Mine) rather than IOP (Instance of Person)
      const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
      
      // Enhanced debugging for generation
      console.log('[NetworkSettings] 🔍 DEVICE INVITATION GENERATION:');
      console.log('  - Generated URL length:', inviteUrl.length);
      console.log('  - Generated URL starts with:', inviteUrl.substring(0, 50));
      console.log('  - Generated URL ends with:', inviteUrl.substring(inviteUrl.length - 50));
      console.log('  - Contains edda.one:', inviteUrl.includes('edda.one') ? '✅ YES' : '❌ NO');
      console.log('  - Contains hash (#):', inviteUrl.includes('#'));
      console.log('  - Full generated URL:', inviteUrl);
      
      setInviteQRData(inviteUrl);
      console.log('[NetworkSettings] Generated IOM invitation URL for device pairing successfully');
      
    } catch (error) {
      console.error('[NetworkSettings] Failed to generate device invitation:', error);
      Alert.alert('Error', 'Failed to generate device invitation. Please try again.');
    } finally {
      setIsGeneratingInvite(false);
    }
  };
  
  // Handle add person button press
  const handleAddPersonPress = () => {
    const buttonPressId = `press_${Date.now()}`;
    console.log(`[NetworkSettings] 🔧 BUTTON ${buttonPressId}: "INVITE PERSON" button pressed`);
    console.log(`[NetworkSettings] 🔧 BUTTON ${buttonPressId}: Current state before press:`);
    console.log('  - inviteQRData:', inviteQRData ? 'has data' : 'null');
    console.log('  - isInvitePersonVisible:', isInvitePersonVisible);
    console.log('  - invitationType:', invitationType);
    console.log('  - isGeneratingInvite:', isGeneratingInvite);
    
    setInvitationType('person');
    setIsInvitePersonVisible(true);
    
    console.log(`[NetworkSettings] 🔧 BUTTON ${buttonPressId}: State set, calling generatePersonInvitation()`);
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
    const copyId = `copy_${Date.now()}`;
    console.log(`[NetworkSettings] 🔧 COPY ${copyId}: Copy button pressed, inviteQRData:`, inviteQRData ? 'exists' : 'null');
    
    if (inviteQRData) {
      try {
        // Enhanced debugging for copy issues (matching InviteScreen debugging)
        console.log(`[NetworkSettings] 🔧 COPY ${copyId}: 🔍 COPY DEBUG - Full URL details:`);
        console.log('  - URL length:', inviteQRData.length);
        console.log('  - URL starts with:', inviteQRData.substring(0, 50));
        console.log('  - URL ends with:', inviteQRData.substring(inviteQRData.length - 50));
        console.log('  - Contains hash (#):', inviteQRData.includes('#'));
        console.log('  - Hash position:', inviteQRData.indexOf('#'));
        console.log('  - Contains semicolon (;):', inviteQRData.includes(';') ? '⚠️ YES - BROKEN FORMAT!' : '✅ NO');
        console.log('  - Contains edda.one:', inviteQRData.includes('edda.one') ? '✅ YES' : '❌ NO');
        console.log('  - Contains {:', inviteQRData.includes('{') ? '✅ YES (JSON)' : '❌ NO');
        console.log('  - Full URL:', inviteQRData);
        
        // Perform the copy operation
        await Clipboard.setStringAsync(inviteQRData);
        
        // Immediately verify what was actually copied
        const copiedContent = await Clipboard.getStringAsync();
        console.log('[NetworkSettings] 🔍 COPY VERIFICATION:');
        console.log('  - Copied length:', copiedContent.length);
        console.log('  - Copied starts with:', copiedContent.substring(0, 50));
        console.log('  - Copied ends with:', copiedContent.substring(copiedContent.length - 50));
        console.log('  - Copy matches original:', copiedContent === inviteQRData ? '✅ YES' : '❌ NO');
        console.log('  - Full copied content:', copiedContent);
        
        if (copiedContent !== inviteQRData) {
          console.error('[NetworkSettings] ❌ COPY CORRUPTION DETECTED!');
          console.error('  - Original URL:', inviteQRData);
          console.error('  - Copied content:', copiedContent);
          Alert.alert('Copy Warning', 'The copied link may be corrupted. Please try generating a new code.');
        } else {
          console.log('[NetworkSettings] ✅ Copy verification successful');
          Alert.alert('Copied!', 'Invitation link copied to clipboard.');
        }
        
      } catch (error) {
        console.error('[NetworkSettings] Failed to copy to clipboard:', error);
        Alert.alert('Error', 'Failed to copy invitation data.');
      }
    } else {
      console.warn('[NetworkSettings] No invitation data to copy');
      Alert.alert('Error', 'No invitation data available to copy.');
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
              <Ionicons name="close" size={28} color={theme.colors.onSurface} />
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
        presentationStyle="fullScreen"
        onRequestClose={() => {
          setIsInvitePersonVisible(false);
          setInviteQRData(null);
        }}
      >
        <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <SafeAreaView style={[styles.inviteModalContainer, { backgroundColor: theme.colors.background }]}>
          <View style={styles.inviteModalHeader}>
            <TouchableOpacity
              style={styles.inviteModalCloseButton}
              onPress={() => {
                setIsInvitePersonVisible(false);
                setInviteQRData(null);
              }}
            >
              <Ionicons name="close" size={28} color={theme.colors.primary} />
            </TouchableOpacity>
            <Text style={styles.inviteModalTitle}>
              {invitationType === 'person' ? 'Invite Person' : 'Add Device'}
            </Text>
          </View>
          
          <ScrollView style={[styles.inviteModalContent, { backgroundColor: theme.colors.background }]}>
            <Text style={styles.inviteDescription}>
              {invitationType === 'person' 
                ? 'Share this QR code or invitation link with someone to add them to your network. They can scan the QR code or click the link to connect.'
                : 'Use this QR code or invitation link to add another device of yours to your network. Scan this with your other device or share the link to yourself.'
              }
            </Text>
            
            {isGeneratingInvite ? (
              <View style={styles.inviteLoadingContainer}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
                <Text style={styles.inviteLoadingText}>Generating invitation...</Text>
              </View>
            ) : inviteQRData ? (
              <View style={styles.qrCodeContainer}>
                <QRCode
                  value={inviteQRData}
                  size={250}
                  color={theme.colors.onSurface}
                  backgroundColor={theme.colors.surface}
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
                    <Ionicons name="copy-outline" size={20} color={theme.colors.primary} />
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
                  color={theme.colors.primary} 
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
                    <ActivityIndicator size="small" color={theme.colors.primary} />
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
                  color={theme.colors.primary} 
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
                  { backgroundColor: device.isConnected ? theme.colors.primary : theme.colors.error }
                ]} />
                <Ionicons 
                  name="chevron-forward" 
                  size={16} 
                  color={theme.colors.onSurfaceVariant} 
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
                  <Ionicons name="chevron-down" size={16} color={theme.colors.onSurfaceVariant} />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {allIoMConnections ? `${allIoMConnections.length} connection(s)` : 'Loading...'}
              </Text>
              
              <View style={styles.paginationControls}>
                <TouchableOpacity disabled={true}>
                  <Ionicons name="chevron-back" size={24} color={theme.colors.outline} />
                </TouchableOpacity>
                <TouchableOpacity disabled={true}>
                  <Ionicons name="chevron-forward" size={24} color={theme.colors.outline} />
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
                  color={theme.colors.primary} 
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
                  backgroundColor: connection.summary.activeConnections > 0 ? theme.colors.primary : theme.colors.error,
                  borderWidth: connection.summary.activeConnections > 0 && connection.summary.activeConnections < connection.summary.totalConnections ? 2 : 0,
                  borderColor: theme.colors.tertiary
                }
              ]} />
                <Ionicons 
                  name="chevron-forward" 
                  size={16} 
                  color={theme.colors.onSurfaceVariant} 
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
                  <Ionicons name="chevron-down" size={16} color={theme.colors.onSurfaceVariant} />
                </TouchableOpacity>
              </View>
              
              <Text style={styles.paginationText}>
                {connections ? `${connections.length} connection(s)` : 'Loading...'}
              </Text>
              
              <View style={styles.paginationControls}>
                <TouchableOpacity>
                  <Ionicons name="chevron-back" size={24} color={theme.colors.onSurfaceVariant} />
                </TouchableOpacity>
                <TouchableOpacity>
                  <Ionicons name="chevron-forward" size={24} color={theme.colors.onSurfaceVariant} />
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
        contentContainerStyle={{ paddingBottom: 20, backgroundColor: theme.colors.background }}
      />
    );
  };
  
  // Render advanced settings tab
  const renderAdvancedTab = () => (
    <ScrollView style={styles.tabContent}>
      <SettingsSection title="CommServer Configuration">
        <Text style={styles.advancedDescription}>
          Configure the CommServer URL for peer-to-peer connections.
        </Text>
        
        <View style={styles.commServerUrlContainer}>
          <Text style={styles.settingLabel}>CommServer URL:</Text>
          {editingCommServerUrl ? (
            <View style={styles.urlEditContainer}>
              <TextInput
                style={styles.urlInput}
                value={tempCommServerUrl}
                onChangeText={setTempCommServerUrl}
                placeholder="wss://comm10.dev.refinio.one"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.urlButtonContainer}>
                <TouchableOpacity
                  style={[styles.urlButton, styles.saveButton]}
                  onPress={async () => {
                    try {
                      await updateCommServerUrl(tempCommServerUrl);
                      setEditingCommServerUrl(false);
                    } catch (error) {
                      Alert.alert('Error', 'Failed to update CommServer URL');
                    }
                  }}
                >
                  <Text style={styles.urlButtonText}>Save</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.urlButton, styles.cancelButton]}
                  onPress={() => {
                    setTempCommServerUrl(commServerUrl);
                    setEditingCommServerUrl(false);
                  }}
                >
                  <Text style={styles.urlButtonText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.urlDisplayContainer}>
              <Text style={styles.urlDisplay}>{commServerUrl}</Text>
              <View style={styles.urlButtonContainer}>
                <TouchableOpacity
                  style={[styles.urlButton, styles.editButton]}
                  onPress={() => setEditingCommServerUrl(true)}
                >
                  <Text style={styles.urlButtonText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.urlButton, styles.resetButton]}
                  onPress={async () => {
                    Alert.alert(
                      'Reset CommServer URL',
                      'Reset to default URL (wss://comm10.dev.refinio.one)?',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { 
                          text: 'Reset', 
                          style: 'destructive',
                          onPress: async () => {
                            try {
                              await resetCommServerUrl();
                            } catch (error) {
                              Alert.alert('Error', 'Failed to reset CommServer URL');
                            }
                          }
                        }
                      ]
                    );
                  }}
                >
                  <Text style={styles.urlButtonText}>Reset</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </SettingsSection>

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

        <TouchableOpacity
          style={[styles.diagnosticButton]}
          onPress={async () => {
            try {
              setIsTestingEddaProcessing(true);
              await testEddaProcessingLogic();
            } catch (error) {
              console.error('[NetworkSettings] Edda processing test error:', error);
            } finally {
              setIsTestingEddaProcessing(false);
            }
          }}
          disabled={isTestingEddaProcessing}
        >
          <Text style={styles.diagnosticButtonText}>
            {isTestingEddaProcessing ? '🔍 Testing edda.one Logic...' : '🔍 Test edda.one Processing'}
          </Text>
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
      <SettingsSection title="CommServer Protocol Test">
        <View style={styles.diagnosticsContainer}>
          <Text style={styles.sectionSubtitle}>
            Validate CommServer protocol implementation and identity consistency
          </Text>
          <View style={styles.diagnosticsWrapper}>
            <CommServerProtocolTestComponent />
          </View>
        </View>
      </SettingsSection>
      
      <SettingsSection title="Invitation Compatibility Test">
        <View style={styles.diagnosticsContainer}>
          <Text style={styles.sectionSubtitle}>
            Test lama invitation generation and edda.one compatibility
          </Text>
          <TouchableOpacity
            style={{
              backgroundColor: theme.colors.primary,
              paddingVertical: 12,
              paddingHorizontal: 20,
              borderRadius: 8,
              alignItems: 'center',
              marginTop: 10
            }}
            onPress={runInvitationTest}
          >
            <Text style={{ color: theme.colors.onPrimary, fontWeight: '500' }}>
              Run Invitation Test
            </Text>
          </TouchableOpacity>
        </View>
      </SettingsSection>
      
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
            <Ionicons name="chevron-back" size={24} color={theme.colors.primary} />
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

export default NetworkSettingsScreen; 