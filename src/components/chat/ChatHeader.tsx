/**
 * ChatHeader Component
 * 
 * Header component for the chat screen showing model selection and status.
 */

import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Appbar, Text, Menu, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Model } from '@src/models/chat/types';
import { DEFAULT_MODELS } from '@src/models/chat/types';
import { ConnectionStatus } from '@src/types/connection';

export interface ChatHeaderProps {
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
}

export default function ChatHeader({
  selectedModel,
  availableModels,
  onModelSelect,
  status,
  onBack,
  onSettings,
}: ChatHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [menuVisible, setMenuVisible] = React.useState(false);
  
  const statusColor = React.useMemo(() => {
    switch (status) {
      case 'connected':
        return theme.colors.primary;
      case 'connecting':
        return theme.colors.tertiary;
      case 'disconnected':
        return theme.colors.error;
      default:
        return theme.colors.error;
    }
  }, [status, theme.colors]);

  return (
    <Appbar.Header
      style={[
        styles.header,
        { 
          backgroundColor: theme.colors.surface,
          height: Platform.OS === 'ios' ? 44 + insets.top : 56,
          paddingTop: Platform.OS === 'ios' ? insets.top : 0,
        },
      ]}
    >
      {onBack && (
        <Appbar.BackAction onPress={onBack} />
      )}
      
      <Appbar.Content
        title={selectedModel.name}
        titleStyle={styles.title}
        subtitle={selectedModel.description}
      />
      
      <View style={styles.statusContainer}>
        <View 
          style={[
            styles.statusDot,
            { backgroundColor: statusColor }
          ]} 
        />
      </View>
      
      <Menu
        visible={menuVisible}
        onDismiss={() => setMenuVisible(false)}
        anchor={
          <Appbar.Action 
            icon="dots-vertical" 
            onPress={() => setMenuVisible(true)}
          />
        }
      >
        {availableModels.map((model) => (
          <Menu.Item
            key={model.id}
            title={model.name}
            leadingIcon={model.isLocal ? 'laptop' : 'cloud'}
            onPress={() => {
              onModelSelect(model);
              setMenuVisible(false);
            }}
          />
        ))}
      </Menu>
      
      {onSettings && (
        <Appbar.Action icon="cog" onPress={onSettings} />
      )}
    </Appbar.Header>
  );
}

const styles = StyleSheet.create({
  header: {
    elevation: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  statusContainer: {
    marginRight: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
}); 