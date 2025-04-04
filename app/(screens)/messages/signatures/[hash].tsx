import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useTheme, Text, List, IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { Namespaces } from '@src/i18n/namespaces';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import QRCode from 'react-native-qrcode-svg';

interface MessageSignature {
  signer: string;
  timestamp: Date;
  certificate: string;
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

  // Generate the route for the QR code
  const route = `/(screens)/messages/signatures/${messageHash}`;

  React.useEffect(() => {
    const loadSignatures = async () => {
      if (!messageHash) return;

      try {
        // Get message directly by hash
        const result = await getObjectByIdHash(ensureIdHash(messageHash)) as VersionedObjectResult<ChatMessage>;
        
        if (!result || !result.obj || result.obj.$type$ !== 'ChatMessage') {
          setError(t('signatures.messageNotFound'));
          setLoading(false);
          return;
        }
        
        const message = result.obj;
        
        // Get signatures from attachments
        const signatureHashes = (message.attachments || []) as SHA256Hash[];
        const messageSignatures: MessageSignature[] = [];
        
        // Load each signature object
        for (const hash of signatureHashes) {
          try {
            const signatureResult = await getObjectByIdHash(ensureIdHash(hash.toString()));
            if (signatureResult?.obj?.$type$ === 'MessageSignature') {
              messageSignatures.push({
                signer: signatureResult.obj.signer,
                timestamp: new Date(signatureResult.obj.timestamp),
                certificate: signatureResult.obj.certificate
              });
            }
          } catch (err) {
            console.error('Error loading signature:', err);
          }
        }
        
        setSignatures(messageSignatures);
        setLoading(false);
      } catch (err) {
        console.error('Error loading signatures:', err);
        setError(t('signatures.loadError'));
        setLoading(false);
      }
    };

    loadSignatures();
  }, [messageHash, t]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen
        options={{
          title: t('signatures.title'),
          headerLeft: () => (
            <IconButton
              icon="arrow-left"
              onPress={() => router.back()}
            />
          ),
        }}
      />

      {loading ? (
        <View style={styles.centerContent}>
          <Text>{t('signatures.loading')}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContent}>
          <Text style={[styles.errorText, { color: theme.colors.error }]}>{error}</Text>
        </View>
      ) : signatures.length === 0 ? (
        <View style={styles.centerContent}>
          <Text>{t('signatures.noSignatures')}</Text>
        </View>
      ) : (
        <ScrollView style={styles.content}>
          <View style={styles.qrContainer}>
            <QRCode
              value={route}
              size={150}
              color={theme.colors.onBackground}
              backgroundColor={theme.colors.background}
            />
            <Text style={[styles.routeText, { color: theme.colors.onBackground }]}>
              {route}
            </Text>
          </View>
          <List.Section>
            {signatures.map((signature, index) => (
              <List.Item
                key={index}
                title={signature.signer}
                description={signature.timestamp.toLocaleString()}
                left={props => <List.Icon {...props} icon="certificate" />}
                onPress={() => {
                  // Handle certificate viewing/verification
                  console.log('View certificate:', signature.certificate);
                }}
              />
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
  },
  qrContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    marginBottom: 16,
  },
  routeText: {
    marginTop: 8,
    fontSize: 12,
  },
}); 