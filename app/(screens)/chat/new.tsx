import React, { useState } from 'react';
import { View, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { TextInput, Surface, IconButton } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import { useNotificationContext, NOTIFICATION } from '@/components/notification/SnackbarNotification';
import { useTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';

export default function NewTopic() {
  const { model } = useModel();
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { setNotificationMessage, setNotificationType } = useNotificationContext();
  const { theme } = useTheme();
  const { t } = useTranslation();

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
        <Surface style={[styles.section, { backgroundColor: theme.colors.surfaceVariant }]}>
          <View style={styles.sectionContent}>
            <TextInput
              label={t('chat.topicName')}
              value={name}
              onChangeText={setName}
              style={[styles.input, { backgroundColor: theme.colors.surface }]}
              disabled={isSubmitting}
              autoFocus
              onSubmitEditing={handleSubmit}
              returnKeyType="done"
            />
          </View>
        </Surface>

        <Surface style={[styles.section, { backgroundColor: theme.colors.surfaceVariant }]}>
          <View style={styles.sectionContent}>
            <View style={styles.buttonContainer}>
              <Button
                title={t('common.create')}
                onPress={handleSubmit}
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