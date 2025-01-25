/**
 * ChatHeader Component
 * 
 * Header component for the chat screen showing model selection and status.
 */

import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Appbar, Text, Menu, Surface, useTheme } from 'react-native-paper';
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
        <Menu
          visible={menuVisible}
          onDismiss={() => setMenuVisible(false)}
          anchor={
            <Appbar.Action
              icon="chevron-down"
              onPress={() => setMenuVisible(true)}
              style={styles.modelSelector}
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
        <Appbar.Content
          title={t(selectedModel.description)}
          subtitle={getStatusText(status)}
          titleStyle={styles.title}
          subtitleStyle={[
            styles.subtitle,
            { color: status === 'connected' ? theme.colors.primary : theme.colors.error }
          ]}
        />
        {onSettings && (
          <Appbar.Action icon="cog" onPress={onSettings} />
        )}
      </Appbar.Header>
    </Surface>
  );
};

const styles = StyleSheet.create({
  header: {
    elevation: 0,
  },
  appbar: {
    elevation: 0,
  },
  modelSelector: {
    marginRight: 8,
  },
  title: {
    fontSize: 16,
  },
  subtitle: {
    marginTop: 2,
  },
});