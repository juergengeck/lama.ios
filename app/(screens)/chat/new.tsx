import React, { useState } from 'react';
import { View, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { TextInput, Surface, IconButton, Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import { useNotificationContext, NOTIFICATION } from '@/components/notification/SnackbarNotification';
import { useTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { v4 as uuidv4 } from 'uuid';

export default function NewTopic() {
  const { instance, models } = useInstance();
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { setNotificationMessage, setNotificationType } = useNotificationContext();
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastCreatedTopic, setLastCreatedTopic] = useState<string | null>(null);
  const [showManualNav, setShowManualNav] = useState(false);
  
  const navigateToTopic = (topicId: string) => {
    try {
      router.push(`/(screens)/chat/${topicId}`);
    } catch (e) {
      console.error(`[ChatNewTopic] Navigation failed:`, e);
      setNotificationMessage('Navigation failed. Please use the home button.');
      setNotificationType(NOTIFICATION.Error);
    }
  };
  
  const handleFormSubmit = async () => {
    if (!models?.topicModel) {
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
    setStatusMessage('Creating topic...');
    
    try {
      // Generate a unique ID for the topic
      const topicId = `topic-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      
      // Create a new topic using the TopicModel directly
      console.log(`[ChatNewTopic] Creating topic with ID: ${topicId} and name: ${name.trim()}`);
      const topic = await models.topicModel.createGroupTopic(name.trim(), topicId);
      
      if (!topic) {
        throw new Error('Failed to create topic - no topic response');
      }
      
      // Show success state
      setStatusMessage('Topic ready');
      setLastCreatedTopic(topicId);
      setShowManualNav(true);
      setIsSubmitting(false);
      
      // Navigate
      router.push(`/(screens)/chat/${topicId}`);
    } catch (error) {
      console.error(`[ChatNewTopic] Error:`, error);
      setNotificationMessage(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
      setNotificationType(NOTIFICATION.Error);
      setIsSubmitting(false);
    }
  };
  
  const handleBack = () => {
    router.back();
  };

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen
        options={{
          title: t('chat.newTopic'),
          headerLeft: () => (
            <IconButton
              icon="chevron-left"
              onPress={handleBack}
              style={styles.backButton}
            />
          ),
        }}
      />
      
      <View style={styles.content}>
        {statusMessage && (
          <Surface style={[styles.section, { backgroundColor: theme.colors.primaryContainer }]}>
            <View style={styles.sectionContent}>
              <Text style={{ color: theme.colors.onPrimaryContainer }}>
                {statusMessage}
              </Text>
            </View>
          </Surface>
        )}
        
        {showManualNav && lastCreatedTopic && (
          <Surface style={[styles.section, { backgroundColor: theme.colors.secondaryContainer }]}>
            <View style={styles.sectionContent}>
              <Text style={{ color: theme.colors.onSecondaryContainer, marginBottom: 8, fontWeight: 'bold' }}>
                Topic Created
              </Text>
              <Text style={{ color: theme.colors.onSecondaryContainer, marginBottom: 12 }}>
                Navigate to your new topic:
              </Text>
              <View style={styles.buttonContainer}>
                <Button
                  title="Go to Topic"
                  onPress={() => navigateToTopic(lastCreatedTopic)}
                />
                <Button
                  title="Go Home"
                  onPress={() => router.push('/')}
                  mode="outlined"
                />
              </View>
            </View>
          </Surface>
        )}

        <Surface style={[styles.section, { backgroundColor: theme.colors.surfaceVariant }]}>
          <View style={styles.sectionContent}>
            <TextInput
              label={t('chat.topicName')}
              value={name}
              onChangeText={setName}
              style={[styles.input, { backgroundColor: theme.colors.surface }]}
              disabled={isSubmitting}
              autoFocus
              onSubmitEditing={handleFormSubmit}
              returnKeyType="done"
            />
          </View>
        </Surface>

        <Surface style={[styles.section, { backgroundColor: theme.colors.surfaceVariant }]}>
          <View style={styles.sectionContent}>
            <View style={styles.buttonContainer}>
              <Button
                title={t('common.create')}
                onPress={handleFormSubmit}
                disabled={isSubmitting || !name.trim()}
                loading={isSubmitting}
              />
              <Button
                title={t('common.cancel')}
                onPress={handleBack}
                disabled={isSubmitting}
                mode="outlined"
              />
            </View>
          </View>
        </Surface>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 16,
    maxWidth: 600,
    alignSelf: 'center',
    width: '100%',
  },
  section: {
    marginBottom: 16,
    borderRadius: 12,
  },
  sectionContent: {
    overflow: 'hidden',
    padding: 16,
  },
  input: {
    marginBottom: 8,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  backButton: {
    marginLeft: -4,
  },
}); 