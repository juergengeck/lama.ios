import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import StartChat from '@refinio/one.leute/src/components/startChat/StartChat';

/**
 * Chat screen component that integrates the StartChat component from one.leute
 * with our LLM capabilities.
 */
export default function ChatScreen() {
  const { topicId } = useLocalSearchParams();

  // TODO: Get models from ONE context
  const leuteModel = null;
  const topicModel = null;
  const notifications = undefined;
  const profile = null;

  if (!leuteModel || !topicModel || !profile) {
    return (
      <View style={styles.container}>
        <Text>Loading models...</Text>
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
  },
}); 