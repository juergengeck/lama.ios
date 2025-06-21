import React from 'react';
import { View, StyleSheet, ScrollView, Alert, Linking } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useTheme, Text, List, IconButton, ActivityIndicator, Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { Namespaces } from '@src/i18n/namespaces';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import QRCode from 'react-native-qrcode-svg';

/**
 * Message Signatures Screen
 * 
 * This screen displays certificate information for message authentication.
 * 
 * For more information about the certificate system, see the certs.md file
 * in the project root directory, which documents:
 * - Certificate types and their purposes
 * - How certificates are created and attached to messages
 * - The verification process for certificates
 * - How to use the TrustedKeysManager for advanced certificate operations
 */

interface MessageSignature {
  signer: string;
  timestamp: Date;
  certificate: string;
  certificateType?: string;
  certificateData?: any;
  isValid?: boolean;
}

export default function SignaturesScreen() {
  const params = useLocalSearchParams();
  const messageHash = Array.isArray(params.hash) ? params.hash[0] : params.hash;
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [signatures, setSignatures] = React.useState<MessageSignature[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [errorDetails, setErrorDetails] = React.useState<string | null>(null);
  const instance = useInstance();
  // Flag to prevent repeated loading attempts
  const hasAttemptedLoad = React.useRef(false);

  // Generate the route for the QR code
  const route = `/(screens)/messages/signatures/${messageHash}`;

  const showCertificateHelp = () => {
    Alert.alert(
      "Message Certificates",
      "Certificates authenticate messages and verify their origin. System messages use 'system-message-authentication' certificates, while user messages use 'user-message-authentication' certificates.\n\nFor more information, see certs.md in the project documentation.",
      [
        { text: "OK" }
      ]
    );
  };

  React.useEffect(() => {
    // Prevent repeated loading attempts
    if (hasAttemptedLoad.current) {
      return;
    }
    
    hasAttemptedLoad.current = true;
    
    const loadSignatures = async () => {
      if (!messageHash) {
        setError(t('signatures.invalidHash'));
        setLoading(false);
        return;
      }

      try {
        console.log(`[SignaturesScreen] Loading signatures for message: ${messageHash}`);
        
        // Try getting direct channel access through a topic room
        const topicId = messageHash.toString();
        let channelObject = null;
        
        try {
          // Check if we have a topic model with access to this channel
          if (instance?.models?.topicModel) {
            const topicModel = instance.models.topicModel;
            try {
              console.log(`[SignaturesScreen] Trying to enter topic room for: ${topicId}`);
              const topicRoom = await topicModel.enterTopicRoom(topicId);
              
              if (topicRoom && topicRoom.topic) {
                console.log(`[SignaturesScreen] Successfully entered topic room`);
                // Now access messages through the channel directly
                const channel = topicRoom.topic.channel;
                if (channel) {
                  channelObject = await topicModel.topics.queryByIdHash(channel);
                  console.log(`[SignaturesScreen] Got channel object: ${channelObject ? 'yes' : 'no'}`);
                }
              }
            } catch (err) {
              console.log(`[SignaturesScreen] Topic room approach failed:`, err);
            }
          }
        } catch (err) {
          console.log(`[SignaturesScreen] Topic model approach failed:`, err);
        }
        
        // Fallback to direct object access but handle HTML errors
        let message: InstanceType<typeof ChatMessage> | null = null;
        try {
          console.log(`[SignaturesScreen] Using direct object access with getObjectByIdHash`);
          const result = await getObjectByIdHash(ensureIdHash(messageHash));
          
          // Check if we got HTML instead of object
          if (result && typeof result === 'object' && 'toString' in result && 
              result.toString().includes && result.toString().includes('<div')) {
            console.log(`[SignaturesScreen] Received HTML instead of object`);
            throw new Error("Invalid data format (HTML received)");
          }
          
          if (!result) {
            throw new Error('Message not found');
          }
          
          if (!result.obj || result.obj.$type$ !== 'ChatMessage') {
            // If we have a channel object, try to get the message directly
            if (channelObject) {
              console.log(`[SignaturesScreen] Trying channel object approach`);
              // Implement channel-specific message fetching here if needed
            } else {
              throw new Error(`Invalid object type: ${result.obj?.$type$ || 'unknown'}`);
            }
          } else {
            message = result.obj as InstanceType<typeof ChatMessage>;
          }
        } catch (err) {
          // Check for the M2O-PH1 error which indicates HTML parsing issues
          if (err && err.toString().includes('M2O-PH1') && err.toString().includes('itemscope')) {
            console.log('[SignaturesScreen] Got HTML parsing error, using alternate approach');
            
            // Try to extract hash directly from error message if it contains valid hashes
            const errorMsg = err.toString();
            const hashMatches = errorMsg.match(/[a-f0-9]{64}/g);
            
            if (hashMatches && hashMatches.length > 0) {
              console.log(`[SignaturesScreen] Found potential hashes in error: ${hashMatches.length}`);
              // Use these hashes as signature references directly
              const messageSignatures: MessageSignature[] = [];
              
              // Only use unique hashes to avoid duplicates
              const uniqueHashes = [...new Set(hashMatches)];
              
              // Create a signature object for each hash
              for (const hash of uniqueHashes) {
                // Avoid using the message hash itself as a signature reference
                if (hash !== messageHash.toString()) {
                  messageSignatures.push({
                    signer: 'Reference ID',
                    timestamp: new Date(),
                    certificate: hash
                  });
                }
              }
              
              console.log(`[SignaturesScreen] Created ${messageSignatures.length} signature references`);
              setSignatures(messageSignatures);
              setLoading(false);
              return;
            } else {
              throw new Error('HTML format received and no valid hashes found');
            }
          } else {
            console.error('[SignaturesScreen] Error in direct object access:', err);
            throw err;
          }
        }
        
        if (!message) {
          throw new Error('Could not load message data');
        }
        
        // TypeScript assertion: we know message is not null after the check above
        const typedMessage = message as InstanceType<typeof ChatMessage>;
        
        console.log(`[SignaturesScreen] Message loaded: ${typedMessage.$type$}, attachments: ${typedMessage.attachments?.length || 0}`);
        
        // Get signatures from attachments
        const signatureHashes = (typedMessage.attachments || []) as SHA256Hash[];
        const messageSignatures: MessageSignature[] = [];
        
        if (signatureHashes.length === 0) {
          console.log(`[SignaturesScreen] No attachments/signatures found`);
          setSignatures([]);
          setLoading(false);
          return;
        }
        
        // Load each signature object
        for (const hash of signatureHashes) {
          try {
            console.log(`[SignaturesScreen] Loading signature: ${hash.toString()}`);
            const signatureResult = await getObjectByIdHash(ensureIdHash(hash.toString()));
            
            if (!signatureResult || !signatureResult.obj) {
              console.warn(`[SignaturesScreen] Signature object not found: ${hash.toString()}`);
              continue;
            }
            
            if (signatureResult.obj.$type$ === 'MessageSignature') {
              console.log(`[SignaturesScreen] Signature loaded successfully`);
              
              // Determine certificate type based on the certificate string or hash prefix
              let certificateType = signatureResult.obj.certificate || '';
              const hashString = hash.toString();
              
              // Detect certificate type based on hex prefix if not explicitly set
              if (!certificateType || certificateType === 'undefined') {
                if (hashString.startsWith("73797300")) { // "sys\0" in hex
                  certificateType = 'system-message-authentication';
                } else if (hashString.startsWith("75736572")) { // "user" in hex
                  certificateType = 'user-message-authentication';
                } else if (hashString.startsWith("616900")) { // "ai\0" in hex
                  certificateType = 'ai-message-authentication';
                }
              }
              
              // Create a more user-friendly display name for the certificate type
              let displayCertType = certificateType;
              if (certificateType === 'system-message-authentication') {
                displayCertType = 'System';
              } else if (certificateType === 'user-message-authentication') {
                displayCertType = 'User';
              } else if (certificateType === 'ai-message-authentication') {
                displayCertType = 'AI';
              }
              
              messageSignatures.push({
                signer: signatureResult.obj.signer || 'Unknown signer',
                timestamp: new Date(signatureResult.obj.timestamp || Date.now()),
                certificate: signatureResult.obj.certificate || '',
                certificateType: displayCertType,
                certificateData: signatureResult.obj.data || signatureResult.obj.certificateData || undefined,
                isValid: signatureResult.obj.isValid === undefined ? undefined : !!signatureResult.obj.isValid
              });
            } else if (signatureResult.obj.$type$ === 'Certificate' || signatureResult.obj.$type$ === 'MessageCertificate') {
              // Handle dedicated certificate objects
              console.log(`[SignaturesScreen] Certificate loaded: ${signatureResult.obj.$type$}`);
              
              // For dedicated certificate objects, determine type from the hash or object properties
              let certificateType = signatureResult.obj.type || 'certificate';
              const hashString = hash.toString();
              
              // Detect certificate type based on hex prefix if not explicitly set
              if (!certificateType || certificateType === 'certificate' || certificateType === 'undefined') {
                if (hashString.startsWith("73797300")) { // "sys\0" in hex
                  certificateType = 'System';
                } else if (hashString.startsWith("75736572")) { // "user" in hex
                  certificateType = 'User';
                } else if (hashString.startsWith("616900")) { // "ai\0" in hex
                  certificateType = 'AI';
                }
              }
              
              messageSignatures.push({
                signer: signatureResult.obj.issuer || signatureResult.obj.signer || 'Certificate Authority',
                timestamp: new Date(signatureResult.obj.timestamp || signatureResult.obj.issuedAt || Date.now()),
                certificate: hash.toString(),
                certificateType: certificateType,
                certificateData: signatureResult.obj.data || signatureResult.obj,
                isValid: signatureResult.obj.isValid === undefined ? undefined : !!signatureResult.obj.isValid
              });
            } else {
              console.warn(`[SignaturesScreen] Unknown signature type: ${signatureResult.obj.$type$}`);
            }
          } catch (err) {
            console.error(`[SignaturesScreen] Error loading signature ${hash.toString()}:`, err);
          }
        }
        
        console.log(`[SignaturesScreen] Loaded ${messageSignatures.length} signatures`);
        setSignatures(messageSignatures);
        setLoading(false);
        
      } catch (err: any) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.error('[SignaturesScreen] Error loading signatures:', err);
        setError(t('signatures.loadError'));
        setErrorDetails(`Error: ${errorMsg}`);
        setLoading(false);
      }
    };

    loadSignatures();
  }, [messageHash, t, instance]);

  const handleShowErrorDetails = () => {
    if (errorDetails) {
      Alert.alert('Error Details', errorDetails);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen
        options={{
          title: t('signatures.title'),
          headerRight: () => (
            <IconButton
              icon="help-circle"
              onPress={showCertificateHelp}
            />
          ),
        }}
      />

      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>{t('signatures.loading')}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContent}>
          <Text style={[styles.errorText, { color: theme.colors.error }]}>{error}</Text>
          {errorDetails && (
            <IconButton
              icon="information"
              size={24}
              onPress={handleShowErrorDetails}
              style={styles.infoButton}
            />
          )}
        </View>
      ) : signatures.length === 0 ? (
        <View style={styles.centerContent}>
          <Text>{t('signatures.noSignatures')}</Text>
        </View>
      ) : (
        <ScrollView style={styles.content}>
          <View style={styles.infoCard}>
            <Text style={styles.infoText}>
              Message certificates verify the authenticity of messages in the system.
              See our documentation for more details.
            </Text>
          </View>

          <View style={styles.qrContainer}>
            <QRCode
              value={route}
              size={150}
              color={theme.colors.onBackground}
              backgroundColor={theme.colors.background}
            />
            <Text style={[styles.routeText, { color: theme.colors.onSurfaceVariant }]} numberOfLines={2} ellipsizeMode="middle">
              {messageHash}
            </Text>
          </View>
          <List.Section>
            <List.Subheader style={styles.listSubheader}>Certificate Details</List.Subheader>
            {signatures.map((signature, index) => (
              <View key={index} style={styles.certificateListItem}>
                <List.Item
                  title={
                    <View style={styles.titleContainer}>
                      <Text style={styles.signerTitle}>{signature.signer}</Text>
                      {signature.certificateType && (
                        <View style={[styles.certTypeBadge, { backgroundColor: theme.colors.primaryContainer }]}>
                          <Text style={[styles.certTypeText, { color: theme.colors.onPrimaryContainer }]}>
                            {signature.certificateType}
                          </Text>
                        </View>
                      )}
                      {signature.isValid !== undefined && (
                        <View style={[
                          styles.validityBadge, 
                          { backgroundColor: signature.isValid ? '#4caf50' : theme.colors.error }
                        ]}>
                          <Text style={[styles.validityText, { color: 'white' }]}>
                            {signature.isValid ? 'Valid' : 'Invalid'}
                          </Text>
                        </View>
                      )}
                    </View>
                  }
                  description={() => (
                    <View style={styles.certificateContainer}>
                      <Text style={styles.certificateText} numberOfLines={2} ellipsizeMode="middle">
                        {signature.certificate}
                      </Text>
                      <Text style={styles.timestampText}>
                        • {signature.timestamp.toLocaleString()}
                      </Text>
                      {signature.certificateData && (
                        <Text style={styles.certificateDataText} numberOfLines={1} ellipsizeMode="tail">
                          With verification data
                        </Text>
                      )}
                    </View>
                  )}
                  left={props => (
                    <List.Icon 
                      {...props} 
                      icon={signature.certificateType ? "certificate-outline" : "certificate"} 
                      color={signature.isValid === true ? '#4caf50' : 
                             signature.isValid === false ? theme.colors.error :
                             theme.colors.primary} 
                    />
                  )}
                  onPress={() => {
                    const detailsText = `Type: ${signature.certificateType || signature.signer}\nCertificate ID: ${signature.certificate}\nTimestamp: ${signature.timestamp.toLocaleString()}${signature.isValid !== undefined ? '\nStatus: ' + (signature.isValid ? 'Valid' : 'Invalid') : ''}`;
                    
                    Alert.alert(
                      "Certificate Details", 
                      detailsText,
                      [
                        { text: "Close" },
                        { 
                          text: "Learn More", 
                          onPress: showCertificateHelp 
                        }
                      ]
                    );
                  }}
                  style={styles.listItem}
                />
              </View>
            ))}
          </List.Section>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  errorText: {
    fontSize: 16,
    textAlign: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  qrContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    paddingTop: 32,
    marginTop: 8,
    marginBottom: 16,
  },
  routeText: {
    marginTop: 8,
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  infoButton: {
    marginTop: 8,
  },
  infoCard: {
    margin: 16,
    padding: 16,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
  },
  infoText: {
    fontSize: 14,
    lineHeight: 20,
  },
  certificateContainer: {
    flexDirection: 'column',
    flex: 1,
    marginTop: 4,
  },
  certificateText: {
    fontSize: 13,
    flexShrink: 1,
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  timestampText: {
    fontSize: 12,
    opacity: 0.8,
  },
  listSubheader: {
    fontSize: 16,
    fontWeight: '600',
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  signerTitle: {
    fontSize: 15,
    fontWeight: '500',
    marginRight: 8,
  },
  certTypeBadge: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginRight: 6,
  },
  certTypeText: {
    fontSize: 10,
    fontWeight: '500',
  },
  validityBadge: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  validityText: {
    fontSize: 10,
    fontWeight: '500',
  },
  certificateDataText: {
    fontSize: 11,
    fontStyle: 'italic',
    opacity: 0.7,
    marginTop: 2,
  },
  certificateListItem: {
    marginVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  listItem: {
    paddingVertical: 8,
  }
}); 