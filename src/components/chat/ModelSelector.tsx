import React from 'react';
import { View, StyleSheet } from 'react-native';
import { List, Text, useTheme } from 'react-native-paper';
import type { LLMUIModel } from '@src/recipes/llm';

interface ModelSelectorProps {
  selectedModel: LLMUIModel | null;
  models: LLMUIModel[];
  onSelect: (model: LLMUIModel) => void;
}

export function ModelSelector({ selectedModel, models, onSelect }: ModelSelectorProps) {
  const theme = useTheme();

  if (models.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text variant="titleMedium" style={styles.title}>Available Models</Text>
      <List.Section>
        {models.map((model) => (
          <List.Item
            key={model.id}
            title={model.name}
            description={model.description}
            left={props => <List.Icon {...props} icon={model.isLocal ? 'laptop' : 'cloud'} />}
            onPress={() => onSelect(model)}
            style={[
              styles.item,
              selectedModel?.id === model.id && {
                backgroundColor: theme.colors.primaryContainer
              }
            ]}
          />
        ))}
      </List.Section>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  title: {
    marginBottom: 8,
  },
  item: {
    borderRadius: 8,
    marginVertical: 4,
  }
}); 