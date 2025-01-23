import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text, ActivityIndicator } from 'react-native-paper';
import StartChat from '@src/components/chat/StartChat';
import { useInstance } from '@src/providers/app';

/**
 * Chat screen component that integrates our mobile-optimized StartChat component
 * with LLM capabilities.
 */
export default function ChatScreen() {
  const { topicId } = useLocalSearchParams();
  const { instance, isAuthenticated } = useInstance();
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    async function initModels() {
      try {
        if (!instance) {
          throw new Error('Instance not available');
        }
        
        // Ensure models are initialized
        await instance.init();
        
        setIsLoading(false);
      } catch (err) {
        console.error('[ChatScreen] Error initializing models:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize chat');
        setIsLoading(false);
      }
    }

    if (isAuthenticated) {
      initModels();
    }
  }, [instance, isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Text>Please log in to access chat.</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Initializing chat...</Text>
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

  // Get models from instance
  const leuteModel = instance?.leuteModel;
  const topicModel = instance?.topicModel;
  const notifications = instance?.notifications;
  const profile = instance?.profile;

  if (!leuteModel || !topicModel || !profile) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>Required models not available</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StartChat
        leuteModel={leuteModel}
        topicModel={topicModel}
        receiverProfile={profile}
        notifications={notifications}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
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