import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, useTheme as usePaperTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import type { JournalEntry } from '@/recipes/JournalRecipes';
import type { Model } from '@src/models/Model';
import { Card, ActionButton } from '@src/components/layout';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

/**
 * Component for displaying recent journal entries in a collapsible card on the home screen
 */
export function JournalCard() {
  const [expanded, setExpanded] = useState(true);
  const paperTheme = usePaperTheme();
  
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
      <Card title="Recent Journal Entries">
        <Text style={{ textAlign: 'center', padding: 16 }}>Loading journal entries...</Text>
      </Card>
    );
  }

  return (
    <Card 
      title="Recent Journal Entries"
      expandable={true}
      expanded={expanded}
      onToggleExpand={() => setExpanded(!expanded)}
    >
      {entries.length === 0 ? (
        <ActionButton
          label="Add Entry"
          onPress={handleAddEntry}
          variant="full-width"
        />
      ) : (
        <View>
          {entries.slice(0, 5).map((entry: JournalEntry) => (
            <TouchableOpacity
              key={entry.id}
              onPress={() => handleEntryPress(entry.id)}
              style={styles.entryItem}
            >
              <View style={styles.entryContent}>
                <Text style={[styles.entryTitle, { color: paperTheme.colors.onSurface }]}>
                  {new Date(entry.timestamp).toLocaleDateString()}
                </Text>
                <Text style={[styles.entryDescription, { color: paperTheme.colors.onSurfaceVariant }]} numberOfLines={2} ellipsizeMode="tail">
                  {typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data)}
                </Text>
              </View>
              <View style={styles.rightContent}>
                <Text style={[styles.timestamp, { color: paperTheme.colors.onSurfaceVariant }]}>
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </Text>
                <TouchableOpacity
                  onPress={() => handleEntryPress(entry.id)}
                  hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
                >
                  <MaterialCommunityIcons name="chevron-right" size={24} color={paperTheme.colors.onSurfaceVariant} />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          ))}
          <ActionButton
            label="Add Entry"
            onPress={handleAddEntry}
            variant="full-width"
            style={{ marginTop: 16 }}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  entryItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.29)',
  },
  entryContent: {
    flex: 1,
  },
  entryTitle: {
    fontSize: 16,
    fontWeight: '500',
  },
  entryDescription: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 2,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timestamp: {
    marginRight: 8,
    fontSize: 13,
  },
}); 