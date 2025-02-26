import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Card, List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import type { JournalEntry } from '@/recipes/JournalRecipes';
import type { Model } from '@src/models/Model';

/**
 * Component for displaying recent journal entries in a collapsible card on the home screen
 */
export function JournalCard() {
  const [expanded, setExpanded] = useState(true);
  const theme = useTheme();
  
  // Safely access the model with error handling
  let model: Model | undefined;
  try {
    const oneContext = useModel();
    model = oneContext.model;
  } catch (error) {
    console.log('Model not yet initialized:', error);
    model = undefined;
  }
  
  const [entries, setEntries] = useState<JournalEntry[]>([]);

  // Load journal entries when model changes
  React.useEffect(() => {
    async function loadEntries() {
      if (!model?.journalModel) return;
      
      const loadedEntries: JournalEntry[] = [];
      const iterator = model.journalModel.entriesIterator();
      
      try {
        for await (const entry of iterator) {
          loadedEntries.push(entry);
        }
        // Sort by timestamp descending (newest first)
        loadedEntries.sort((a, b) => b.timestamp - a.timestamp);
        setEntries(loadedEntries);
      } catch (error) {
        console.error('[JournalCard] Failed to load entries:', error);
      }
    }

    loadEntries();
  }, [model?.journalModel]);

  const handleEntryPress = (entryId: string) => {
    router.push(`/journal/${entryId}`);
  };

  const handleAddEntry = () => {
    router.push('/journal/new');
  };

  // If model is not initialized, show a loading state
  if (!model) {
    return (
      <Card style={styles.card}>
        <Card.Title title="Recent Journal Entries" />
        <Card.Content>
          <Text>Loading journal entries...</Text>
        </Card.Content>
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <TouchableOpacity onPress={() => setExpanded(!expanded)}>
        <Card.Title
          title="Recent Journal Entries"
          right={(props) => (
            <IconButton
              {...props}
              icon={expanded ? 'chevron-up' : 'chevron-down'}
              onPress={() => setExpanded(!expanded)}
            />
          )}
        />
      </TouchableOpacity>

      {expanded && (
        <Card.Content>
          {entries.length === 0 ? (
            <Button
              title="Add Entry"
              onPress={handleAddEntry}
              mode="outlined"
              style={styles.addButton}
              textStyle={{ color: theme.colors.primary }}
            />
          ) : (
            <List.Section>
              {entries.slice(0, 5).map((entry: JournalEntry) => (
                <List.Item
                  key={entry.id}
                  title={new Date(entry.timestamp).toLocaleDateString()}
                  description={typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data)}
                  right={(props) => (
                    <View style={styles.rightContent}>
                      <Text style={styles.timestamp}>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </Text>
                      <IconButton {...props} icon="chevron-right" />
                    </View>
                  )}
                  onPress={() => handleEntryPress(entry.id)}
                />
              ))}
              <List.Item
                title="Add Entry"
                left={props => <List.Icon {...props} icon="plus" />}
                onPress={handleAddEntry}
              />
            </List.Section>
          )}
        </Card.Content>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: 16,
  },
  addButton: {
    marginVertical: 8,
    borderRadius: 8,
    height: 48,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timestamp: {
    opacity: 0.6,
    marginRight: 8,
  },
}); 