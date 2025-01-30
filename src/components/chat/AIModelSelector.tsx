/**
 * AI Model Selector Component
 * 
 * Allows selecting between different AI models (local and cloud).
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Button, Menu } from 'react-native-paper';
import type { AIModel } from '@src/types/ai';

interface AIModelSelectorProps {
  /**
   * Currently selected model
   */
  selectedModel: AIModel | null;

  /**
   * Available models to select from
   */
  models: AIModel[];

  /**
   * Callback when a model is selected
   */
  onSelect: (model: AIModel) => void;

  /**
   * Loading state
   */
  loading?: boolean;
}

export function AIModelSelector({
  selectedModel,
  models,
  onSelect,
  loading = false
}: AIModelSelectorProps) {
  const [visible, setVisible] = React.useState(false);

  const openMenu = () => setVisible(true);
  const closeMenu = () => setVisible(false);

  const handleSelect = (model: AIModel) => {
    onSelect(model);
    closeMenu();
  };

  return (
    <View style={styles.container}>
      <Menu
        visible={visible}
        onDismiss={closeMenu}
        anchor={
          <Button
            mode="outlined"
            onPress={openMenu}
            loading={loading}
            disabled={loading}
          >
            {selectedModel?.name || 'Select Model'}
          </Button>
        }
      >
        {models.map(model => (
          <Menu.Item
            key={model.id}
            onPress={() => handleSelect(model)}
            title={model.name}
            disabled={loading}
          />
        ))}
      </Menu>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 8,
  }
}); 