/**
 * ChatHeader Component
 * 
 * Header component for the chat screen showing model selection and status.
 */

import React from 'react';
import { View, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { Appbar, Text, Menu, Surface, useTheme, Avatar } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';

export interface Model extends Recipe {
  id: string;
  name: OneObjectTypeNames;
  description: string;
  isLocal: boolean;
  $type$: 'Recipe';
  rule: RecipeRule[];
}

export const DEFAULT_MODELS: Model[] = [
  {
    id: 'llama-2-7b',
    name: 'LLM' as OneObjectTypeNames,
    description: 'settings.models.llama2.description',
    isLocal: true,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'claude-instant',
    name: 'LLM' as OneObjectTypeNames,
    description: 'settings.models.claude.description',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
];

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

export interface ChatHeaderProps {
  /**
   * Topic name/title
   */
  topicName: string;

  /**
   * Topic description or last message preview
   */
  topicDescription?: string;

  /**
   * Number of participants
   */
  participantCount?: number;

  /**
   * Currently selected model
   */
  selectedModel: Model;
  
  /**
   * Available models
   */
  availableModels: Model[];
  
  /**
   * Called when a model is selected
   */
  onModelSelect: (model: Model) => void;
  
  /**
   * Connection status
   */
  status: ConnectionStatus;
  
  /**
   * Called when back button is pressed
   */
  onBack?: () => void;
  
  /**
   * Called when settings button is pressed
   */
  onSettings?: () => void;

  /**
   * Called when topic info is pressed
   */
  onTopicInfoPress?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  topicName,
  topicDescription,
  participantCount,
  selectedModel,
  availableModels,
  onModelSelect,
  status,
  onBack,
  onSettings,
  onTopicInfoPress,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [menuVisible, setMenuVisible] = React.useState(false);
  const { t } = useTranslation('settings');
  
  const getStatusText = (status: ConnectionStatus) => {
    switch (status) {
      case 'connected':
        return t('settings.aiProviders.status.connected');
      case 'connecting':
        return t('settings.aiProviders.status.connecting');
      case 'disconnected':
        return t('settings.aiProviders.status.disconnected');
    }
  };

  return (
    <Surface style={[styles.header, { paddingTop: insets.top }]} elevation={1}>
      <Appbar.Header style={styles.appbar} mode="center-aligned">
        {onBack && (
          <Appbar.BackAction onPress={onBack} />
        )}
        
        <TouchableOpacity 
          style={styles.topicInfo}
          onPress={onTopicInfoPress}
          disabled={!onTopicInfoPress}
        >
          <View style={styles.topicContainer}>
            <Text variant="titleMedium" numberOfLines={1} style={styles.topicName}>
              {topicName}
            </Text>
            {topicDescription && (
              <Text variant="bodySmall" numberOfLines={1} style={styles.topicDescription}>
                {topicDescription}
              </Text>
            )}
            {participantCount && (
              <Text variant="labelSmall" style={styles.participants}>
                {participantCount} participants
              </Text>
            )}
          </View>
        </TouchableOpacity>

        <View style={styles.actions}>
          <Menu
            visible={menuVisible}
            onDismiss={() => setMenuVisible(false)}
            anchor={
              <Appbar.Action
                icon="chevron-down"
                onPress={() => setMenuVisible(true)}
              />
            }
          >
            {availableModels.map((model) => (
              <Menu.Item
                key={model.id}
                onPress={() => {
                  onModelSelect(model);
                  setMenuVisible(false);
                }}
                title={t(model.description)}
                leadingIcon={model.isLocal ? 'laptop' : 'cloud'}
              />
            ))}
          </Menu>
          
          {onSettings && (
            <Appbar.Action icon="cog" onPress={onSettings} />
          )}
        </View>
      </Appbar.Header>
    </Surface>
  );
};

const styles = StyleSheet.create({
  header: {
    width: '100%',
  },
  appbar: {
    backgroundColor: 'transparent',
  },
  topicInfo: {
    flex: 1,
    marginHorizontal: 16,
  },
  topicContainer: {
    justifyContent: 'center',
  },
  topicName: {
    fontWeight: '600',
  },
  topicDescription: {
    opacity: 0.7,
  },
  participants: {
    opacity: 0.5,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  }
});