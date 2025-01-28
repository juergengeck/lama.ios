import React, { useState } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { TextInput, Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import { useNotificationContext, NOTIFICATION } from '@/components/notification/SnackbarNotification';

export default function NewTopic() {
  const { model } = useModel();
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { setNotificationMessage, setNotificationType } = useNotificationContext();

  const handleSubmit = async () => {
    if (!model?.topicModel) {
      setNotificationMessage('Error: Topic model not initialized');
      setNotificationType(NOTIFICATION.Error);
      return;
    }

    if (!name.trim()) {
      setNotificationMessage('Please enter a topic name');
      setNotificationType(NOTIFICATION.Error);
      return;
    }

    setIsSubmitting(true);
    try {
      const topic = await model.topicModel.createGroupTopic(name.trim());
      router.push(`/chat/${topic.id}`);
    } catch (error) {
      console.error('Failed to create topic:', error);
      setNotificationMessage('Failed to create topic');
      setNotificationType(NOTIFICATION.Error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    router.back();
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.content}>
        <Text style={styles.title}>Create New Topic</Text>
        
        <View style={styles.field}>
          <TextInput
            label="Topic Name"
            value={name}
            onChangeText={setName}
            style={styles.input}
            disabled={isSubmitting}
            autoFocus
          />
        </View>

        <View style={styles.buttonContainer}>
          <Button
            title="Create"
            onPress={handleSubmit}
            disabled={isSubmitting || !name.trim()}
            loading={isSubmitting}
          />
          <Button
            title="Cancel"
            onPress={handleBack}
            disabled={isSubmitting}
            mode="outlined"
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5'
  },
  content: {
    flex: 1,
    padding: 20,
    maxWidth: 600,
    alignSelf: 'center',
    width: '100%'
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 24,
    textAlign: 'center'
  },
  field: {
    marginBottom: 20,
  },
  input: {
    backgroundColor: '#fff',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: 'auto',
    paddingBottom: 20,
  }
}); 