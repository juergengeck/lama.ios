import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text, ActivityIndicator } from 'react-native-paper';
import { Chat } from '@src/components/chat/Chat';
import { useInstance } from '@src/providers/app';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

/**
 * Dynamic chat route component that handles individual chat rooms
 * Accepts a topic ID parameter and renders the chat interface
 */
export default function ChatRoom() {
  const { id } = useLocalSearchParams();
  const { instance, isAuthenticated } = useInstance();
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const { t } = useTranslation();

  React.useEffect(() => {
    async function initChat() {
      try {
        if (!instance) {
          throw new Error('Instance not available');
        }
        
        // Check if models are ready instead of initializing
        if (instance.state.currentState !== 'Initialised') {
          throw new Error('Instance not initialized');
        }
        
        setIsLoading(false);
      } catch (err) {
        console.error('[ChatRoom] Error initializing chat:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize chat');
        setIsLoading(false);
      }
    }

    if (isAuthenticated) {
      initChat();
    }
  }, [instance, isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Text>{t('common.errors.unauthorized')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>{t('common.status.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  // Get required models from instance
  const leuteModel = instance?.leuteModel;
  const topicModel = instance?.topicModel;
  const channelManager = instance?.channelManager;
  const notifications = instance?.notifications;

  if (!leuteModel || !topicModel || !channelManager || !notifications) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{t('common.errors.modelsNotAvailable')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <Chat
        topicModel={topicModel}
        leuteModel={leuteModel}
        channelManager={channelManager}
        notifications={notifications}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 16,
    textAlign: 'center',
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
  },
}); 