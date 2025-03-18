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

export default function NewTopicScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ 
    contactId?: string;
    contactPersonId?: string;
    contactName?: string;
  }>();
  const { instance } = useInstance() as { instance: any };
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [name, setName] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);
  const [topicType, setTopicType] = React.useState('regular');
  const [cloudEnabled, setCloudEnabled] = React.useState(false);
  const [aiModel, setAiModel] = React.useState<AIAssistantModel | null>(null);
  const [selectedContactName, setSelectedContactName] = React.useState<string | undefined>(params.contactName);
  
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
            
            // Check if cloud provider is enabled
            const cloudConfig = await assistantModel.getProviderConfig('cloud');
            setCloudEnabled(cloudConfig?.enabled === true && !!cloudConfig?.settings?.apiKey);
            
            console.log('[NewTopicScreen] Cloud provider enabled:', cloudConfig?.enabled);
            console.log('[NewTopicScreen] Cloud provider has API key:', !!cloudConfig?.settings?.apiKey);
          }
        } catch (error) {
          console.error('[NewTopicScreen] Error checking cloud provider:', error);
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

  const handleCreate = async () => {
    if (!name.trim() || !instance?.topicModel) return;

    setIsCreating(true);
    try {
      let topicId;
      
      if (topicType === 'ai' && aiModel) {
        // Create an AI topic using the AI assistant model
        topicId = await aiModel.createNewTopic(name.trim());
      } else if (params.contactPersonId) {
        // Create a one-to-one topic with the selected contact
        console.log(`[NewTopicScreen] Creating one-to-one topic with contact ${params.contactPersonId}`);
        
        // Get current user's personId
        const me = await instance.leuteModel.me();
        const myPersonId = me.personId;
        
        if (!myPersonId) {
          throw new Error('Could not get current user personId');
        }
        
        // Create the topic
        const topic = await (instance.topicModel as any).createOneToOneTopic(
          myPersonId,
          params.contactPersonId as SHA256IdHash<Person>
        );
        
        // Update name if needed
        if (name && topic) {
          topic.name = name.trim();
          // Persist the change if needed
          await (instance.topicModel as any).saveTopic(topic);
        }
        
        topicId = topic.id;
      } else {
        // Create a regular group topic
        const topic = await (instance.topicModel as any).createGroupTopic(name.trim());
        topicId = topic.id;
      }
      
      // Navigate to the new topic
      router.push(`/(screens)/topics/${topicId}`);
    } catch (error) {
      console.error('Failed to create topic:', error);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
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
          onPress={handleCreate}
          loading={isCreating}
          disabled={!name.trim() || isCreating}
          style={styles.button}
          contentStyle={styles.buttonContent}
        >
          {t('topics.create')}
        </Button>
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
}); 