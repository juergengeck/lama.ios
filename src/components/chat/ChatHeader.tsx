/**
 * ChatHeader Component
 * 
 * Header component for the chat screen showing model selection and status.
 */

import React from 'react';
import { View, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { Appbar, Text, Menu, Surface, useTheme, Avatar, IconButton } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { LLMUIModel } from '@src/types/llm';

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

interface ChatHeaderProps {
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
  selectedModel?: LLMUIModel | null;
  
  /**
   * Available models
   */
  availableModels?: LLMUIModel[];
  
  /**
   * Called when a model is selected
   */
  onModelSelect?: (model: LLMUIModel) => void;
  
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
  const tChat = useTranslation('chat').t;
  
  const getStatusIcon = (status: ConnectionStatus) => {
    switch (status) {
      case 'connected':
        return 'antenna';
      case 'connecting':
        return 'antenna-off';
      case 'disconnected':
        return 'antenna-off';
    }
  };

  return (
    <Surface style={[styles.header, { paddingTop: insets.top * 0.2 }]} elevation={0}>
      <Appbar.Header style={styles.appbar} mode="center-aligned">
        {onBack && (
          <IconButton
            icon="arrow-left"
            size={22}
            onPress={onBack}
            style={styles.backButton}
          />
        )}
        
        <TouchableOpacity 
          style={styles.topicInfo}
          onPress={onTopicInfoPress}
          disabled={!onTopicInfoPress}
        >
          <View style={styles.topicContainer}>
            <Text variant="titleMedium" numberOfLines={1} style={styles.topicName}>
              {topicName || tChat('title')}
            </Text>
            {topicDescription && (
              <Text variant="bodySmall" numberOfLines={1} style={styles.topicDescription}>
                {topicDescription}
              </Text>
            )}
            {participantCount !== undefined && (
              <Text variant="labelSmall" style={styles.participants}>
                {participantCount === 1 
                  ? tChat('participantCount_one', { count: 1, defaultValue: '1 participant' }) 
                  : tChat('participantCount_other', { count: participantCount, defaultValue: `${participantCount} participants` })}
              </Text>
            )}
          </View>
        </TouchableOpacity>

        <View style={styles.actions}>
          <Menu
            visible={menuVisible}
            onDismiss={() => setMenuVisible(false)}
            anchor={
              <TouchableOpacity onPress={() => setMenuVisible(true)}>
                <View style={styles.modelStatus}>
                  <Text variant="bodySmall" style={styles.modelName}>
                    {selectedModel?.displayName}
                  </Text>
                  <IconButton
                    icon={getStatusIcon(status)}
                    size={16}
                    style={styles.statusIcon}
                    iconColor={status === 'connected' ? theme.colors.primary : theme.colors.error}
                  />
                </View>
              </TouchableOpacity>
            }
          >
            {availableModels?.map((model) => (
              <Menu.Item
                key={model.id}
                onPress={() => {
                  onModelSelect?.(model);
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
    borderBottomWidth: 0,
  },
  appbar: {
    backgroundColor: 'transparent',
    height: 40,
  },
  topicInfo: {
    flex: 1,
    marginHorizontal: 8,
  },
  topicContainer: {
    justifyContent: 'center',
    height: 'auto',
    paddingVertical: 0,
  },
  topicName: {
    fontWeight: '600',
    fontSize: 16,
    marginTop: -3,
  },
  topicDescription: {
    opacity: 0.7,
    fontSize: 12,
  },
  participants: {
    fontSize: 10,
    opacity: 0.6,
    marginTop: -1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  modelStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  modelName: {
    fontWeight: '600',
    fontSize: 12,
    marginRight: 4,
  },
  statusIcon: {
    margin: 0,
    padding: 0,
  },
  backButton: {
    margin: 0,
    padding: 0,
  },
});