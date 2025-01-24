/**
 * ChatHeader Component
 * 
 * Header component for the chat screen showing model selection and status.
 */

import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Appbar, Text, Menu, Surface, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
    description: 'Local Llama 2 model optimized for Apple Silicon',
    isLocal: true,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'claude-instant',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Fast and efficient model from Anthropic',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
];

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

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

export const ChatHeader = ({
  selectedModel,
  availableModels,
  onModelSelect,
  status,
  onBack,
  onSettings,
}: ChatHeaderProps) => {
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
    <Surface style={styles.headerContainer} elevation={1}>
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
          title={
            <View style={styles.titleContainer}>
              <Text variant="titleMedium" style={styles.title}>
                {selectedModel.name}
              </Text>
              <Text variant="labelSmall" style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}>
                {selectedModel.description}
              </Text>
            </View>
          }
        />
        
        <View style={styles.statusContainer}>
          <View 
            style={[
              styles.statusDot,
              { 
                backgroundColor: statusColor,
                shadowColor: statusColor,
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.3,
                shadowRadius: 2,
                elevation: 2,
              }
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
              title={
                <View>
                  <Text variant="bodyMedium">{model.name}</Text>
                  <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {model.description}
                  </Text>
                </View>
              }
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
    </Surface>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  header: {
    elevation: 0,
  },
  titleContainer: {
    flex: 1,
  },
  title: {
    fontSize: 16,
  },
  subtitle: {
    marginTop: 2,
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