import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useTheme, Text, TextInput, Button, RadioButton, Divider, Chip } from 'react-native-paper';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import AIAssistantModel from '@src/models/AIAssistantModel';
import type { AppModel } from '@src/models/AppModel';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { TopicModelAPI } from '@src/types/interfaces';
import { getModel } from '@src/initialization';

// Use our centralized interface instead of defining a local one
// This is the only change needed
interface CreateGroupTopic extends TopicModelAPI {
  // Any additional methods specific to this component, if needed
}

export default function NewTopicScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ 
    contactId?: string;
    contactPersonId?: string;
    contactName?: string;
    myPersonId?: string;
  }>();
  const { instance } = useInstance() as { instance: any };
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [name, setName] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);
  const [topicType, setTopicType] = React.useState('regular');
  const [cloudEnabled, setCloudEnabled] = React.useState(false);
  const [aiModel, setAiModel] = React.useState<AIAssistantModel | null>(null);
  const [selectedContactName, setSelectedContactName] = React.useState<string | undefined>(params.contactName);
  const [lastCreatedTopic, setLastCreatedTopic] = React.useState<string | null>(null);
  const [navigationFailed, setNavigationFailed] = React.useState(false);
  const [showManualNav, setShowManualNav] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [buttonPressCount, setButtonPressCount] = React.useState(0);
  
  // Check if cloud provider is enabled
  React.useEffect(() => {
    const checkCloudProvider = async () => {
      if (instance) {
        // Create an AIAssistantModel instance to check cloud provider status
        try {
          const me = await instance.leuteModel?.me();
          if (me) {
            const profile = await me.mainProfile();
            const assistantModel = new AIAssistantModel(
              instance.leuteModel,
              profile.personId,
              profile.idHash,
              instance
            );
            
            setAiModel(assistantModel);
            
            // Check if cloud provider is enabled - handle case where method doesn't exist
            let cloudEnabled = false;
            try {
              if (typeof assistantModel.getProviderConfig === 'function') {
            const cloudConfig = await assistantModel.getProviderConfig('cloud');
                cloudEnabled = cloudConfig?.enabled === true && !!cloudConfig?.settings?.apiKey;
              } else {
                console.log('[NewTopicScreen] getProviderConfig method not available, assuming cloud is disabled');
              }
              setCloudEnabled(cloudEnabled);
              
              console.log('[NewTopicScreen] Cloud provider enabled:', cloudEnabled);
            } catch (configError) {
              console.warn('[NewTopicScreen] Error checking cloud config:', configError);
              setCloudEnabled(false);
            }
          }
        } catch (error) {
          console.error('[NewTopicScreen] Error initializing AI assistant model:', error);
        }
      }
    };
    
    checkCloudProvider();
  }, [instance]);

  // Set default name if contact is provided
  React.useEffect(() => {
    if (params.contactName && !name) {
      setName(`Chat with ${params.contactName}`);
    }
  }, [params.contactName, name]);

  const handleButtonPress = () => {
    // This will log every time the button is physically pressed, 
    // regardless of the disabled state
    const count = buttonPressCount + 1;
    setButtonPressCount(count);
    console.log(`[NewTopicScreen] Button press detected! Count: ${count}`);
    setStatusMessage(`Button press detected (#${count}). ${!name.trim() ? 'Name is empty!' : ''}`);
    
    // If the button is disabled, explain why
    if (!name.trim()) {
      setErrorMessage("Button disabled: Name field is empty");
    } else if (isCreating) {
      setErrorMessage("Button disabled: Creation already in progress");
    }
  };

  const forceCreate = () => {
    console.warn('[NewTopicScreen] Force creating topic is not supported - use proper topic creation methods');
    setErrorMessage('Force creating topics is not supported - please use the normal create button');
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      setErrorMessage('Please enter a topic name');
      return;
    }

    setIsCreating(true);
    setErrorMessage('');
    setStatusMessage('Creating topic...');

    try {
      // Get the model instance
      const model = getModel();
      if (!model?.topicModel) {
        throw new Error('TopicModel not available');
      }

      // Get the ChannelManager from the TopicModel
      const channelManager = (model.topicModel as any).channelManager;
      if (!channelManager) {
        throw new Error('ChannelManager not available from TopicModel');
      }

      // Generate a consistent topic ID
      const topicId = `Topic_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
      
      // Check if topic already exists (unlikely with our generated ID, but good practice)
      const existingTopic = await model.topicModel.topics.queryById(topicId);
      if (existingTopic) {
        console.log(`[NewTopicScreen] Found existing topic: ${existingTopic.id}`);
        setStatusMessage(`Topic already exists: ${existingTopic.id}`);
        router.push(`/topics/${existingTopic.id}`);
        return;
      }
      
      // First make sure the channel exists and is in cache
      const channelInfoIdHash = await channelManager.createChannel(topicId);
      const channelInfo = await channelManager.getObjects({
        channelInfoIdHash: channelInfoIdHash
      });
      
      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Failed to get channel info for topic ${topicId}`);
      }

      // Now create the topic
      const topic = await model.topicModel.createGroupTopic(name.trim());
      console.log(`[NewTopicScreen] Topic created successfully:`, topic);
      setStatusMessage(`Topic created successfully: ${topic.id}`);

      // Navigate to the new topic
      router.push(`/topics/${topic.id}`);
    } catch (error) {
      console.error(`[NewTopicScreen] Error in topic creation:`, error);
      setStatusMessage(`Error in topic creation: ${error instanceof Error ? error.message : String(error)}`);
      setErrorMessage(`Topic creation error: ${error instanceof Error ? error.message : String(error)}`);
      setIsCreating(false);
    }
  };
  
  const tryEmergencyBypass = async (topicId: string) => {
    console.log(`[NewTopicScreen] Using emergency bypass with ID: ${topicId}`);
    
    try {
      // Store a minimal topic
      const { storeUnversionedObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
      
      // Create minimal topic
      const minimalTopic = {
        $type$: 'Topic',
        id: topicId,
        name: name.trim() || 'Untitled Topic'
        // Removed invalid properties:
        // created: Date.now(),
        // modified: Date.now(),
        // messages: []
      };
      
      // Warning: this will likely fail without a channel property
      setStatusMessage(`Warning: Topic may fail to store without a channel property`);
      
      await storeUnversionedObject(minimalTopic);
      console.log(`[NewTopicScreen] Stored minimal topic: ${topicId}`);
      setStatusMessage(`Topic created successfully: ${topicId}`);
      
      // Show manual navigation options
      setLastCreatedTopic(topicId);
      setShowManualNav(true);
      setIsCreating(false);
      
      // Attempt auto-navigation
      try {
        console.log(`[NewTopicScreen] Attempting navigation to: /topics/${topicId}`);
        router.push(`/topics/${topicId}`);
      } catch (navError) {
        console.error(`[NewTopicScreen] Navigation error:`, navError);
        // Navigation error will be handled by the manual navigation UI
      }
    } catch (error) {
      console.error(`[NewTopicScreen] Emergency bypass failed:`, error);
      setErrorMessage(`Emergency bypass error: ${error instanceof Error ? error.message : String(error)}`);
      setIsCreating(false);
    }
  };

  // Manual navigation helper
  const navigateToTopic = (topicId: string) => {
    console.log(`[NewTopicScreen] Manual navigation to topic: ${topicId}`);
    
    try {
      // Try with explicit format
      router.push({
        pathname: '/topics/[id]',
        params: { id: topicId }
      });
    } catch (e) {
      console.error(`[NewTopicScreen] Manual navigation failed:`, e);
      
      // Try a simpler approach
      setTimeout(() => {
        try {
          router.push(`/topics/${topicId}`);
        } catch (e2) {
          console.error(`[NewTopicScreen] Secondary manual navigation failed:`, e2);
          alert(`Cannot navigate to topic. Try restarting the app.`);
        }
      }, 100);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          {/* Status message */}
          {statusMessage && (
            <View style={[styles.topicInfoContainer, { backgroundColor: theme.colors.primaryContainer }]}>
              <Text variant="titleMedium" style={{ marginBottom: 8, color: theme.colors.onPrimaryContainer }}>
                Status
              </Text>
              <Text style={{ color: theme.colors.onPrimaryContainer }}>
                {statusMessage}
              </Text>
            </View>
          )}
          
          {/* Error message */}
          {errorMessage && (
            <View style={[styles.topicInfoContainer, { backgroundColor: theme.colors.errorContainer }]}>
              <Text variant="titleMedium" style={{ marginBottom: 8, color: theme.colors.onErrorContainer }}>
                Error
              </Text>
              <Text style={{ color: theme.colors.onErrorContainer }}>
                {errorMessage}
              </Text>
            </View>
          )}
          
          {/* Show manual navigation options if a topic was created */}
          {showManualNav && lastCreatedTopic && (
            <View style={[styles.topicInfoContainer, { backgroundColor: theme.colors.surfaceVariant }]}>
              <Text variant="titleMedium" style={{ marginBottom: 8, color: theme.colors.onSurfaceVariant }}>
                Topic Created Successfully
              </Text>
              <Text style={{ marginBottom: 12, color: theme.colors.onSurfaceVariant }}>
                Your topic was created. Click the button below to navigate to it.
              </Text>
              <View style={styles.buttonRow}>
                <Button 
                  mode="contained"
                  onPress={() => navigateToTopic(lastCreatedTopic)}
                  style={{ flex: 1, marginRight: 8 }}
                >
                  Go to Topic
                </Button>
                <Button 
                  mode="outlined"
                  onPress={() => router.push('/')}
                  style={{ flex: 1 }}
                >
                  Go to Home
                </Button>
              </View>
            </View>
          )}
          
          {/* Show the created topic ID if navigation failed */}
          {navigationFailed && lastCreatedTopic && !showManualNav && (
            <View style={[styles.topicInfoContainer, { backgroundColor: theme.colors.errorContainer }]}>
              <Text variant="titleMedium" style={{ marginBottom: 8, color: theme.colors.onErrorContainer }}>
                Navigation Failed
              </Text>
              <Text style={{ marginBottom: 4, color: theme.colors.onErrorContainer }}>
                A topic was created but navigation failed. Please try to find it in your topics list.
              </Text>
              <Text style={{ fontWeight: 'bold', color: theme.colors.onErrorContainer }}>
                Topic ID: {lastCreatedTopic}
              </Text>
              <Button 
                mode="contained"
                onPress={() => router.push('/')}
                style={{ marginTop: 12 }}
              >
                Go to Home
              </Button>
            </View>
          )}
          
          {/* Add debug button press counter */}
          {buttonPressCount > 0 && (
            <View style={[styles.topicInfoContainer, { backgroundColor: theme.colors.secondaryContainer }]}>
              <Text variant="titleMedium" style={{ marginBottom: 8, color: theme.colors.onSecondaryContainer }}>
                Button Press Debug
              </Text>
              <Text style={{ color: theme.colors.onSecondaryContainer }}>
                Button has been pressed {buttonPressCount} times
              </Text>
              <Button 
                mode="contained"
                onPress={forceCreate}
                style={{ marginTop: 12, backgroundColor: theme.colors.secondary }}
              >
                Force Create Topic
              </Button>
            </View>
          )}
          
          <View style={styles.inputContainer}>
            <Text variant="titleMedium" style={styles.label}>
              {t('topics.name')}
            </Text>
            
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t('topics.namePlaceholder')}
              mode="outlined"
              style={styles.input}
            />
          </View>
          
          {params.contactName && (
            <View style={styles.contactContainer}>
              <Text variant="titleMedium" style={styles.label}>
                Contact
              </Text>
              <Chip 
                icon="account" 
                mode="outlined"
                style={styles.contactChip}
              >
                {params.contactName}
              </Chip>
            </View>
          )}
          
          {!params.contactPersonId && cloudEnabled && (
            <View style={styles.topicTypeContainer}>
              <Divider style={styles.divider} />
              
              <Text variant="titleMedium" style={styles.typeLabel}>
                Topic Type
              </Text>
              
              <RadioButton.Group 
                onValueChange={value => setTopicType(value)} 
                value={topicType}
              >
                <View style={styles.radioContainer}>
                  <View style={styles.radioItem}>
                    <RadioButton value="regular" />
                    <Text style={styles.radioLabel}>Regular Chat</Text>
                  </View>
                  
                  <View style={styles.radioItem}>
                    <RadioButton value="ai" />
                    <Text style={styles.radioLabel}>AI Chat with Claude</Text>
                  </View>
                </View>
              </RadioButton.Group>
            </View>
          )}
        </View>
      </ScrollView>
      
      <View style={styles.buttonContainer}>
        <Button
          mode="contained"
          onPress={() => {
            handleButtonPress();  // Always log the press
            if (name.trim() && !isCreating) {
              handleCreate();  // Only call handleCreate if conditions are met
            }
          }}
          loading={isCreating}
          disabled={!name.trim() || isCreating}
          style={styles.button}
          contentStyle={styles.buttonContent}
        >
          {t('topics.create')}
        </Button>
        
        {/* Add debug text to show button state */}
        <Text style={{marginTop: 8, fontSize: 12, color: theme.colors.outline}}>
          Button disabled: {(!name.trim() || isCreating) ? 'Yes' : 'No'} 
          {!name.trim() ? ' (empty name)' : ''} 
          {isCreating ? ' (creating in progress)' : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  content: {
    padding: 16,
  },
  inputContainer: {
    marginBottom: 16,
  },
  contactContainer: {
    marginBottom: 16,
  },
  contactChip: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  label: {
    marginBottom: 8,
    fontWeight: '500',
  },
  typeLabel: {
    marginBottom: 16,
    fontWeight: '500',
  },
  input: {
    backgroundColor: 'transparent',
  },
  topicTypeContainer: {
    marginTop: 16,
    marginBottom: 16,
  },
  radioContainer: {
    marginTop: 8,
  },
  radioItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingVertical: 8,
  },
  radioLabel: {
    fontSize: 16,
    marginLeft: 8,
  },
  buttonContainer: {
    padding: 16,
    paddingBottom: 24,
  },
  button: {
    borderRadius: 8,
  },
  buttonContent: {
    paddingVertical: 8,
  },
  divider: {
    marginBottom: 16,
    height: 1,
  },
  topicInfoContainer: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
}); 