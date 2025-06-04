import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { useModel } from '../../hooks/model';
import { LoadingSpinner } from '@src/components/LoadingSpinner';
import { TopicList } from '@src/components/chat/TopicList';
import { ActionButton } from '@src/components/common/ActionButton';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 * Uses the enhanced TopicList component with name resolution and avatars
 */
export function TopicsCard() {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(true);
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  
  // Safely access the model with error handling
  let model: any;
  try {
    const oneContext = useModel();
    model = oneContext.model;
  } catch (error) {
    console.log('Model not yet initialized:', error);
    model = undefined;
  }
  
  // Only get the topic model and channel manager if the model is initialized
  const isModelInitialized = model?.state?.currentState === 'Initialised';
  const topicModel = isModelInitialized ? model?.topicModel : undefined;
  const channelManager = isModelInitialized ? model?._channelManager : undefined;

  const handleTopicPress = async (topicId: string) => {
    // Navigate to topic screen (using the same route as Messages screen)
    router.push(`/(screens)/topics/${topicId}`);
  };

  const handleAddTopic = () => {
    router.push('/(screens)/contacts/invite');
  };

  // Toggle function for showing/hiding topics
  const toggleExpanded = () => {
    setIsExpanded(!isExpanded);
  };

  // If model is not initialized, show a loading state
  if (!model) {
    return (
      <View style={themedStyles.collapsibleSection}>
        <View style={themedStyles.collapsibleHeader}>
          <Text style={themedStyles.collapsibleHeaderText}>Topics</Text>
        </View>
        <View style={[themedStyles.collapsibleContent, styles.loadingContainer]}>
          <LoadingSpinner 
            message="Loading Topics" 
            size="small"
          />
        </View>
      </View>
    );
  }

  return (
    <View style={themedStyles.collapsibleSection}>
      <TouchableOpacity onPress={toggleExpanded} style={themedStyles.collapsibleHeader}>
        <Text style={themedStyles.collapsibleHeaderText}>
          {t('topics.title', { defaultValue: 'Topics' })}
        </Text>
        <IconButton
          icon={isExpanded ? 'chevron-up' : 'chevron-down'}
          onPress={toggleExpanded}
          size={20}
        />
      </TouchableOpacity>

      {isExpanded && (
        <View style={themedStyles.collapsibleContent}>
          {/* Enhanced topic list with name resolution and avatars */}
          {topicModel && channelManager ? (
            <View style={styles.topicListContainer}>
              <TopicList
                topicModel={topicModel}
                channelManager={channelManager}
                onTopicSelect={handleTopicPress}
              />
              {/* Invite Contact button after the list */}
              <ActionButton
                title={t('home:invite_contact', { defaultValue: 'Invite Contact' })}
                onPress={() => router.push('/(screens)/contacts/invite')}
                style={styles.addButton}
              />
            </View>
          ) : (
            <ActionButton
              title={t('home:invite_contact', { defaultValue: 'Invite Contact' })}
              onPress={() => router.push('/(screens)/contacts/invite')}
              style={styles.addButton}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicListContainer: {
    flex: 1,
  },
  addButton: {
    marginTop: 16,
  }
}); 