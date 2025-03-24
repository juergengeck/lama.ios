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
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import { TopicModelAPI } from '@src/types/interfaces';
import { NavigationProp, useNavigation } from '@react-navigation/native';

// Use type aliasing to ensure we're using the centralized definition
// This preserves compatibility with existing code
type CreateGroupTopic = TopicModelAPI;

export default function NewTopic() {
  const { model } = useModel();
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { setNotificationMessage, setNotificationType } = useNotificationContext();
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastCreatedTopic, setLastCreatedTopic] = useState<string | null>(null);
  const [showManualNav, setShowManualNav] = useState(false);
  const navigation = useNavigation<NavigationProp<any>>();
  
  const navigateToTopic = (topicId: string) => {
    console.log(`[ChatNewTopic] Manual navigation to topic: ${topicId}`);
    
    try {
      // Try with explicit format
      router.push(`/chat/${topicId}`);
    } catch (e) {
      console.error(`[ChatNewTopic] Manual navigation failed:`, e);
      
      // Try a simpler approach
      setTimeout(() => {
        try {
          router.push({
            pathname: '/chat/[id]',
            params: { id: topicId }
          });
        } catch (e2) {
          console.error(`[ChatNewTopic] Secondary manual navigation failed:`, e2);
          setNotificationMessage('Navigation failed. Try restarting the app.');
          setNotificationType(NOTIFICATION.Error);
        }
      }, 100);
    }
  };
  
  const debugTopicModel = () => {
    if (!model?.topicModel) {
      console.log(`[ChatNewTopic:Debug] TopicModel is not defined`);
      return;
    }
    
    const topicModel = model.topicModel;
    
    // Check state
    const state = (topicModel as any).state?.currentState;
    console.log(`[ChatNewTopic:Debug] TopicModel state: ${state || 'unknown'}`);
    
    // Check if topicRegistry exists
    const hasTopicRegistry = !!(topicModel as any).topicRegistry;
    console.log(`[ChatNewTopic:Debug] HasTopicRegistry: ${hasTopicRegistry}`);
    
    // Check if ChannelManager is initialized
    const channelManagerState = model.channelManager ? (model.channelManager as any).state?.currentState : 'unknown';
    console.log(`[ChatNewTopic:Debug] ChannelManager state: ${channelManagerState}`);
    
    // Check channel update event - CRITICAL for topic creation to work
    const channelManagerHasUpdateEvent = model.channelManager && 
                                       typeof (model.channelManager as any).onUpdated?.listen === 'function';
    console.log(`[ChatNewTopic:Debug] ChannelManager has onUpdated event: ${channelManagerHasUpdateEvent}`);
    
    // Check if the createGroupTopic method exists
    const hasCreateGroupTopic = typeof (topicModel as any).createGroupTopic === 'function';
    console.log(`[ChatNewTopic:Debug] HasCreateGroupTopic: ${hasCreateGroupTopic}`);
    
    // Check if the createNewTopic method exists
    const hasCreateNewTopic = typeof (topicModel as any).createNewTopic === 'function';
    console.log(`[ChatNewTopic:Debug] HasCreateNewTopic: ${hasCreateNewTopic}`);
    
    // Log any available topics
    if ((topicModel as any).topics) {
      try {
        console.log(`[ChatNewTopic:Debug] Attempting to get topics via topics.all()`);
        const topicsPromise = Promise.resolve((topicModel as any).topics.all());
        topicsPromise.then(topics => {
          console.log(`[ChatNewTopic:Debug] Existing topics count (via topics.all): ${topics?.length || 0}`);
        }).catch(err => {
          console.error(`[ChatNewTopic:Debug] Error getting topics via topics.all:`, err);
        });
      } catch (e) {
        console.error(`[ChatNewTopic:Debug] Error accessing topics.all:`, e);
      }
    }
    
    // Try alternative registry approach
    if ((topicModel as any).topicRegistry) {
      try {
        console.log(`[ChatNewTopic:Debug] Checking topicRegistry directly`);
        const registry = (topicModel as any).topicRegistry;
        
        // Log registry details
        const registryKeys = Object.keys(registry || {});
        console.log(`[ChatNewTopic:Debug] TopicRegistry keys: ${registryKeys.length}`);
        if (registryKeys.length > 0) {
          console.log(`[ChatNewTopic:Debug] First few registry keys: ${registryKeys.slice(0, 3).join(', ')}`);
        }
        
        // Try to get topics via the registry's getAll method
        if (registry && typeof registry.getAll === 'function') {
          const regTopics = registry.getAll();
          console.log(`[ChatNewTopic:Debug] Topics via registry.getAll: ${regTopics?.length || 0}`);
        }
      } catch (regError) {
        console.error(`[ChatNewTopic:Debug] Error accessing topic registry:`, regError);
      }
    }
    
    // Try getting topics via channel manager (most reliable)
    try {
      if (model?.channelManager) {
        console.log(`[ChatNewTopic:Debug] Attempting to get topics via channelManager`);
        
        // Look for topic channels (usually start with "topic-" or have known system names)
        const topicChannelsPromise = Promise.resolve((model.channelManager as any).channels({
          // No filter to get all channels
        }));
        
        topicChannelsPromise.then(channels => {
          const topicChannels = channels.filter((channel: { id: string }) => 
            channel.id.startsWith('topic-') || 
            channel.id === 'everyone' || 
            channel.id === 'glue'
          );
          console.log(`[ChatNewTopic:Debug] Topic channels count: ${topicChannels.length}`);
          if (topicChannels.length > 0) {
            console.log(`[ChatNewTopic:Debug] Topic channel examples: ${topicChannels.slice(0, 3).map((c: { id: string }) => c.id).join(', ')}`);
          }
        }).catch(channelErr => {
          console.error(`[ChatNewTopic:Debug] Error getting channels:`, channelErr);
        });
      }
    } catch (e) {
      console.error(`[ChatNewTopic:Debug] Error checking for topic channels:`, e);
    }
  };
  
  const testChannelCreation = async () => {
    if (!model?.channelManager) {
      console.log(`[ChatNewTopic:Test] ChannelManager is not defined`);
      return false;
    }
    
    try {
      // Generate a test channel id
      const testChannelId = `test-channel-${Date.now()}`;
      console.log(`[ChatNewTopic:Test] Creating test channel with ID: ${testChannelId}`);
      
      // Try to create a channel directly
      const channelId = await (model.channelManager as any).createChannel(testChannelId, null);
      console.log(`[ChatNewTopic:Test] Channel created successfully with ID: ${channelId}`);
      
      // Verify the channel exists
      const exists = await (model.channelManager as any).hasChannel(testChannelId, null);
      console.log(`[ChatNewTopic:Test] Channel exists: ${exists}`);
      
      return exists;
    } catch (error) {
      console.error(`[ChatNewTopic:Test] Channel creation failed:`, error);
      return false;
    }
  };
  
  // Add a direct test for TopicModel functionality
  const testTopicModel = async () => {
    if (!model?.topicModel) {
      setStatusMessage("Error: TopicModel not available");
      return false;
    }
    
    try {
      setStatusMessage("Testing TopicModel registry...");
      console.log(`[ChatNewTopic:Test] Testing TopicModel registry...`);
      
      // Check the registry state
      const topicRegistry = (model.topicModel as any).topicRegistry;
      const hasRegistry = !!topicRegistry;
      console.log(`[ChatNewTopic:Test] TopicModel has registry: ${hasRegistry}`);
      
      // Verify that the topics getter works
      setStatusMessage("Testing topics getter...");
      const topicsGetter = model.topicModel.topics;
      console.log(`[ChatNewTopic:Test] TopicModel.topics:`, topicsGetter);
      
      if ((topicsGetter as any)?.all) {
        try {
          // Attempt to get all topics to verify basic functionality
          setStatusMessage("Getting all topics...");
          const allTopics = await (topicsGetter as any).all();
          console.log(`[ChatNewTopic:Test] Found ${allTopics?.length || 0} topics via all()`);
          
          // Check for the system topics specifically
          const everyoneTopic = await (topicsGetter as any).queryById('EveryoneTopic');
          const glueTopic = await (topicsGetter as any).queryById('GlueOneTopic');
          
          console.log(`[ChatNewTopic:Test] EveryoneTopic found: ${!!everyoneTopic}`);
          console.log(`[ChatNewTopic:Test] GlueOneTopic found: ${!!glueTopic}`);
          
          setStatusMessage(`Found ${allTopics?.length || 0} topics, EveryoneTopic: ${!!everyoneTopic}, GlueOneTopic: ${!!glueTopic}`);
          return true;
        } catch (error) {
          console.error(`[ChatNewTopic:Test] Error accessing topics:`, error);
          setStatusMessage(`Error accessing topics: ${error instanceof Error ? error.message : String(error)}`);
          return false;
        }
      } else {
        console.error(`[ChatNewTopic:Test] TopicModel.topics does not have all() method`);
        setStatusMessage("TopicModel.topics doesn't have the expected methods");
        return false;
      }
    } catch (error) {
      console.error(`[ChatNewTopic:Test] Error testing TopicModel:`, error);
      setStatusMessage(`Error testing TopicModel: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  };
  
  const handleFormSubmit = async () => {
    console.log(`[ChatNewTopic] Starting topic creation with name: ${name}`);
    setStatusMessage("Creating topic...");
    
    // Debug the TopicModel
    debugTopicModel();
    
    // Run a direct test on the TopicModel first
    await testTopicModel();
    
    if (!model?.topicModel) {
      setNotificationMessage('Error: Topic model not initialized');
      setNotificationType(NOTIFICATION.Error);
      setStatusMessage("Error: Topic model not initialized");
      return;
    }
    
    if (!name.trim()) {
      setNotificationMessage('Please enter a topic name');
      setNotificationType(NOTIFICATION.Error);
      setStatusMessage("Please enter a topic name");
      return;
    }
    
    // Test channel creation first
    setStatusMessage("Testing channel creation...");
    const channelCreationWorks = await testChannelCreation();
    if (!channelCreationWorks) {
      setNotificationMessage('Error: Channel creation test failed');
      setNotificationType(NOTIFICATION.Error);
      setStatusMessage("Error: Channel creation test failed");
      return;
    }
    
    setStatusMessage("Channel creation test passed, proceeding with topic creation...");
    
    setIsSubmitting(true);
    
    // Set a safety timeout to clear the spinner state if all else fails
    const safetyTimeout = setTimeout(() => {
      console.warn('[ChatNewTopic] Safety timeout reached, resetting isSubmitting state');
      setIsSubmitting(false);
      setStatusMessage("Creation timed out");
      setNotificationMessage('Topic creation timed out');
      setNotificationType(NOTIFICATION.Error);
    }, 15000); // Increased to 15 seconds safety timeout
    
    try {
      // Create topic using the standard TopicModel API
      console.log(`[ChatNewTopic] Creating topic with name: ${name}`);
      setStatusMessage('Creating topic (this may take a moment)...');

      // Create a progress indicator that updates every second
      let dots = 0;
      const progressIndicator = setInterval(() => {
        dots = (dots + 1) % 4;
        const dotString = '.'.repeat(dots);
        setStatusMessage(`Creating topic (this may take a moment)${dotString}${'  '.repeat(3-dots)}`);
      }, 1000);
      
      // Use our centralized interface instead of local interface
      const topicApi = model.topicModel as unknown as TopicModelAPI;
      const topic = await topicApi.createGroupTopic(name.trim());
      
      // Clear the interval and safety timeout
      clearInterval(progressIndicator);
      clearTimeout(safetyTimeout);
      
      console.log(`[ChatNewTopic] Topic created successfully with ID: ${topic.id}`);
      setStatusMessage(`Topic created successfully: ${topic.id}`);
      
      // Show manual navigation options
      setLastCreatedTopic(topic.id);
      setShowManualNav(true);
      setIsSubmitting(false);
      
      // Attempt auto-navigation
      try {
        console.log(`[ChatNewTopic] Attempting navigation to: /chat/${topic.id}`);
        router.push(`/chat/${topic.id}`);
      } catch (navError) {
        console.error(`[ChatNewTopic] Navigation error:`, navError);
        // Navigation error will be handled by the manual navigation UI
      }
    } catch (error) {
      console.error(`[ChatNewTopic] Error in topic creation:`, error);
      setStatusMessage(`Error in topic creation: ${error instanceof Error ? error.message : String(error)}`);
      setNotificationMessage(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
      setNotificationType(NOTIFICATION.Error);
      
      // Clear the safety timeout on error
      clearTimeout(safetyTimeout);
      
      // Reset state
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
              <Text style={{ color: theme.colors.onPrimaryContainer, marginBottom: 5 }}>
                Status:
              </Text>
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