import React, { useState, useEffect, useCallback } from 'react';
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
import { useModel } from '@src/providers/app/OneProvider';
import { useNetworkSettings } from '@src/hooks/useNetworkSettings';

export default function InviteScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useTranslation('contacts');
  const { model, initialized } = useModel();
  const { connections: liveConnections } = useNetworkSettings();
  const insets = useSafeAreaInsets();
  
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isWaitingForConnection, setIsWaitingForConnection] = useState(false);
  const [connectionCount, setConnectionCount] = useState(0);
  const [pairingCompleted, setPairingCompleted] = useState(false);

  // Simplified invitation generation logic
  useEffect(() => {
    // We only generate the invitation once the AppModel is fully initialized.
    // The `useModel` hook now provides this state.
    if (initialized) {
      console.log('[InviteScreen] AppModel is initialized, generating invitation...');
      generateInvitation();
    } else {
      console.log('[InviteScreen] Waiting for AppModel to be initialized...');
    }
  }, [initialized]); // This effect runs whenever the `initialized` state changes.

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
                router.replace('/(tabs)/home');
              }
            }
          ]
        );
        return true; // Prevent default back action
      }
      // Navigate to home instead of default back action
      router.replace('/(tabs)/home');
      return true; // Prevent default back action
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
              router.replace('/(tabs)/home');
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

  // Generate invitation URL - now called after app is fully initialized
  const generateInvitation = useCallback(async () => {
    if (isGenerating) return; // Prevent multiple simultaneous generations
    
    setIsGenerating(true);
    setError(null);
    
    try {
      if (!model || !model.leuteModel) {
        throw new Error('LeuteModel not available');
      }

      if (!model.inviteManager) {
        throw new Error('InviteManager not available - app may not be fully initialized');
      }
      
      console.log('[InviteScreen] Generating invitation...');
      const url = await model.inviteManager.generateInvitationUrl();
      setInviteUrl(url);
      setIsWaitingForConnection(true); // Start waiting for connections
      console.log('[InviteScreen] ✅ Generated invitation URL successfully');
      
    } catch (err) {
      console.error('[InviteScreen] Failed to generate invitation:', err);
      setError(err instanceof Error ? err.message : 'Failed to generate invitation');
    } finally {
      setIsGenerating(false);
    }
  }, [model, isGenerating]);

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
              router.replace('/(tabs)/home');
            }
          }
        ]
      );
    } else {
      router.replace('/(tabs)/home');
    }
  };

  const renderContent = () => {
    // If the app isn't initialized, show a loading indicator.
    if (!initialized || isGenerating) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={[styles.statusText, { color: theme.colors.onSurface }]}>
            {isGenerating ? 'Generating Secure Code...' : 'Initializing Connection...'}
          </Text>
        </View>
      );
    }
    
    if (error) {
      return (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={[styles.errorText, { color: theme.colors.error }]}>
            {error}
          </Text>
          <TouchableOpacity onPress={generateInvitation} style={[styles.retryButton, { borderColor: theme.colors.error }]}>
            <Text style={[styles.retryButtonText, { color: theme.colors.error }]}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (inviteUrl) {
      return (
        <>
          <View style={[styles.qrCodeContainer, { backgroundColor: theme.colors.surface }]}>
            <QRCode
              value={inviteUrl}
              size={250}
              backgroundColor={theme.colors.surface}
              color={theme.colors.onSurface}
            />
          </View>
          <Text style={[styles.instructionText, { color: theme.colors.onSurface }]}>
            {t('invite.scan_qr_code')}
          </Text>
          
          <TouchableOpacity onPress={copyInvitation} style={[styles.copyButton, { borderColor: theme.colors.primary }]}>
            <Ionicons name="copy-outline" size={24} color={theme.colors.primary} />
            <Text style={[styles.copyButtonText, { color: theme.colors.primary }]}>
              {t('invite.copy_link')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={generateInvitation} style={[styles.regenerateButton, { borderColor: theme.colors.primary }]}>
            <Ionicons name="refresh-outline" size={24} color={theme.colors.primary} />
            <Text style={[styles.regenerateButtonText, { color: theme.colors.primary }]}>
              {t('invite.regenerate_code')}
            </Text>
          </TouchableOpacity>
        </>
      );
    }

    return null; // Should not happen if logic is correct
  };

  return (
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <SafeAreaView style={[styles.inviteModalContainer, { backgroundColor: theme.colors.background }]}>
          <View style={[styles.inviteModalHeader, { backgroundColor: theme.colors.surface, borderBottomWidth: 1, borderBottomColor: theme.colors.outline }]}>
            <TouchableOpacity
              style={styles.inviteModalCloseButton}
              onPress={handleClose}
            >
              <Ionicons name="close" size={28} color={theme.colors.primary} />
            </TouchableOpacity>
            <Text style={[styles.inviteModalTitle, { color: theme.colors.onSurface }]}>Invite Person</Text>
          </View>
          
          <ScrollView style={[styles.inviteModalContent, { backgroundColor: theme.colors.background }]}>
            {renderContent()}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  inviteModalContainer: {
    flex: 1,
    backgroundColor: 'transparent', // Will be set dynamically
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
    color: 'transparent', // Will be set dynamically
  },
  inviteModalContent: {
    flex: 1,
    padding: 16,
    backgroundColor: 'transparent', // Will be set dynamically
  },
  inviteDescription: {
    fontSize: 16,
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
    marginTop: 16,
  },
  qrCodeContainer: {
    alignItems: 'center',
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
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  regenerateButtonText: {
    fontSize: 17,
    fontWeight: '400',
  },
  copyButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    minWidth: 120,
  },
  copyButtonText: {
    fontSize: 17,
    fontWeight: '400',
  },
  inviteErrorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  inviteErrorText: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: 17,
    fontWeight: '400',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  statusText: {
    marginTop: 20,
    fontSize: 16,
    textAlign: 'center',
  },
  errorText: {
    marginTop: 20,
    fontSize: 16,
    textAlign: 'center',
    color: 'red',
  },
  instructionText: {
    marginTop: 20,
    fontSize: 16,
    textAlign: 'center',
  },
}); 