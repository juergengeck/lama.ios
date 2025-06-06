import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ActivityIndicator, 
  TouchableOpacity, 
  ScrollView,
  Alert,
  BackHandler,
  Modal
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useInstance } from '@src/providers/app';
import { useNetworkSettings } from '@src/hooks/useNetworkSettings';

export default function InviteScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useTranslation();
  const { instance } = useInstance();
  const { connections: liveConnections } = useNetworkSettings();
  const insets = useSafeAreaInsets();
  
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isWaitingForConnection, setIsWaitingForConnection] = useState(false);
  const [connectionCount, setConnectionCount] = useState(0);
  const [pairingCompleted, setPairingCompleted] = useState(false);

  // Handle back button to ask for confirmation if waiting for connection
  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isWaitingForConnection) {
        Alert.alert(
          'Cancel Invitation?',
          'Someone might be trying to connect. Are you sure you want to cancel?',
          [
            { text: 'Keep Waiting', style: 'cancel' },
            { 
              text: 'Cancel', 
              style: 'destructive',
              onPress: () => {
                setIsWaitingForConnection(false);
                router.back();
              }
            }
          ]
        );
        return true; // Prevent default back action
      }
      return false; // Allow default back action
    });

    return () => backHandler.remove();
  }, [isWaitingForConnection, router]);

  // Monitor connection changes to detect when someone connects
  useEffect(() => {
    const currentConnectionCount = liveConnections?.length || 0;
    
    // On first load, just set the initial count
    if (connectionCount === 0) {
      setConnectionCount(currentConnectionCount);
      return;
    }
    
    // If we have more connections than before and we're waiting, someone connected
    if (currentConnectionCount > connectionCount && isWaitingForConnection) {
      console.log('[InviteScreen] New connection detected:', currentConnectionCount, 'vs', connectionCount);
      Alert.alert(
        'Connection Established!',
        'Someone has successfully connected to you.',
        [
          {
            text: 'OK',
            onPress: () => {
              setIsWaitingForConnection(false);
              router.back();
    }
          }
        ]
      );
    }
    
    setConnectionCount(currentConnectionCount);
  }, [liveConnections, connectionCount, isWaitingForConnection, router]);

  // NOTE: Pairing success is now handled automatically by LeuteAccessRightsManager
  // based on one.leute reference implementation. UI notifications should be 
  // handled via app state changes rather than direct pairing event listeners.

  // Generate invitation URL using the working pattern from NetworkSettingsScreen
  const generateInvitation = async () => {
    setIsGenerating(true);
    setError(null);
    
    try {
      const { ModelService } = await import('@src/services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel || !appModel.leuteModel) {
        throw new Error('LeuteModel not available');
      }

      if (!appModel.inviteManager) {
        throw new Error('InviteManager not available - app may not be fully initialized');
      }
      
      // Generate invitation URL using AppModel's InviteManager (working method)
      const url = await appModel.inviteManager.generateInvitationUrl();
      setInviteUrl(url);
      setIsWaitingForConnection(true); // Start waiting for connections
      console.log('[InviteScreen] Generated invitation URL successfully');
      
    } catch (err) {
      console.error('[InviteScreen] Failed to generate invitation:', err);
      setError(err instanceof Error ? err.message : 'Failed to generate invitation');
    } finally {
      setIsGenerating(false);
    }
  };

  // Copy invitation to clipboard
  const copyInvitation = async () => {
    console.log('[InviteScreen] Copy button pressed, inviteUrl:', inviteUrl ? 'exists' : 'null');
    
    if (inviteUrl) {
      try {
        // Enhanced debugging for copy issues
        console.log('[InviteScreen] 🔍 COPY DEBUG - Full URL details:');
        console.log('  - URL length:', inviteUrl.length);
        console.log('  - URL starts with:', inviteUrl.substring(0, 50));
        console.log('  - URL ends with:', inviteUrl.substring(inviteUrl.length - 50));
        console.log('  - Contains hash (#):', inviteUrl.includes('#'));
        console.log('  - Hash position:', inviteUrl.indexOf('#'));
        
        // Perform the copy operation
        await Clipboard.setStringAsync(inviteUrl);
        
        // Immediately verify what was actually copied
        const copiedContent = await Clipboard.getStringAsync();
        console.log('[InviteScreen] 🔍 COPY VERIFICATION:');
        console.log('  - Copied length:', copiedContent.length);
        console.log('  - Copied starts with:', copiedContent.substring(0, 50));
        console.log('  - Copied ends with:', copiedContent.substring(copiedContent.length - 50));
        console.log('  - Copy matches original:', copiedContent === inviteUrl ? '✅ YES' : '❌ NO');
        
        if (copiedContent !== inviteUrl) {
          console.error('[InviteScreen] ❌ COPY CORRUPTION DETECTED!');
          console.error('  - Original URL:', inviteUrl);
          console.error('  - Copied content:', copiedContent);
          Alert.alert('Copy Warning', 'The copied link may be corrupted. Please try generating a new code.');
        } else {
          console.log('[InviteScreen] ✅ Copy verification successful');
          Alert.alert('Copied!', 'Invitation link copied to clipboard.');
        }
        
      } catch (error) {
        console.error('[InviteScreen] Failed to copy to clipboard:', error);
        Alert.alert('Error', 'Failed to copy invitation link.');
      }
    } else {
      console.warn('[InviteScreen] No invitation URL to copy');
      Alert.alert('Error', 'No invitation link available to copy.');
    }
  };

  // Generate invitation on mount
  useEffect(() => {
    generateInvitation();
  }, []);

  const handleClose = () => {
    if (isWaitingForConnection) {
      Alert.alert(
        'Cancel Invitation?',
        'Someone might be trying to connect. Are you sure you want to cancel?',
        [
          { text: 'Keep Waiting', style: 'cancel' },
          { 
            text: 'Cancel', 
            style: 'destructive',
            onPress: () => {
              setIsWaitingForConnection(false);
              router.back();
            }
          }
        ]
      );
    } else {
    router.back();
    }
  };

  return (
    <Modal
      visible={true}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.inviteModalContainer}>
        <View style={styles.inviteModalHeader}>
          <TouchableOpacity
            style={styles.inviteModalCloseButton}
            onPress={handleClose}
          >
            <Ionicons name="close" size={28} color="#007aff" />
          </TouchableOpacity>
          <Text style={styles.inviteModalTitle}>Invite Person</Text>
        </View>
        
        <ScrollView style={styles.inviteModalContent}>
          <Text style={styles.inviteDescription}>
            {isWaitingForConnection 
              ? 'Waiting for someone to connect...\nShare this QR code or invitation link with someone to add them to your network. They can scan the QR code or click the link to connect.'
              : 'Share this QR code or invitation link with someone to add them to your network. They can scan the QR code or click the link to connect.'
            }
          </Text>
          
          {isGenerating ? (
            <View style={styles.inviteLoadingContainer}>
              <ActivityIndicator size="large" color="#007aff" />
              <Text style={styles.inviteLoadingText}>Generating invitation...</Text>
            </View>
          ) : inviteUrl ? (
            <View style={styles.qrCodeContainer}>
              <QRCode
                value={inviteUrl}
                size={250}
                color="#000"
                backgroundColor="#fff"
              />
              <Text style={styles.inviteInstructions}>
                Have the person scan this QR code with their camera or QR scanner app
              </Text>
              
              <View style={styles.buttonRow}>
                <TouchableOpacity 
                  style={styles.regenerateButton}
                  onPress={generateInvitation}
                >
                  <Text style={styles.regenerateButtonText}>Generate New Code</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.copyButton}
                  onPress={copyInvitation}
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
                onPress={generateInvitation}
              >
                <Text style={styles.retryButtonText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          )}
      </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  inviteModalContainer: {
    flex: 1,
    backgroundColor: '#f6f6f6',
    paddingTop: 50,
  },
  inviteModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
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