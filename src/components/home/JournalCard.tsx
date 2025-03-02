import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import type { JournalEntry } from '@/recipes/JournalRecipes';
import type { Model } from '@src/models/Model';

/**
 * Component for displaying recent journal entries in a collapsible card on the home screen
 */
export function JournalCard() {
  const [expanded, setExpanded] = useState(true);
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  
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
      <View style={themedStyles.collapsibleSection}>
        <View style={themedStyles.collapsibleHeader}>
          <Text style={themedStyles.collapsibleHeaderText}>Recent Journal Entries</Text>
        </View>
        <View style={themedStyles.collapsibleContent}>
          <Text>Loading journal entries...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={themedStyles.collapsibleSection}>
      <TouchableOpacity onPress={() => setExpanded(!expanded)} style={themedStyles.collapsibleHeader}>
        <Text style={themedStyles.collapsibleHeaderText}>Recent Journal Entries</Text>
        <IconButton
          icon={expanded ? 'chevron-up' : 'chevron-down'}
          onPress={() => setExpanded(!expanded)}
          size={20}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={themedStyles.collapsibleContent}>
          {entries.length === 0 ? (
            <TouchableOpacity
              onPress={handleAddEntry}
              style={themedStyles.actionButton}
            >
              <Text style={themedStyles.actionButtonText}>Add Entry</Text>
            </TouchableOpacity>
          ) : (
            <View>
              {entries.slice(0, 5).map((entry: JournalEntry) => (
                <TouchableOpacity
                  key={entry.id}
                  onPress={() => handleEntryPress(entry.id)}
                  style={styles.entryItem}
                >
                  <View style={styles.entryContent}>
                    <Text style={themedStyles.itemTitle}>
                      {new Date(entry.timestamp).toLocaleDateString()}
                    </Text>
                    <Text style={themedStyles.itemDescription} numberOfLines={2} ellipsizeMode="tail">
                      {typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data)}
                    </Text>
                  </View>
                  <View style={styles.rightContent}>
                    <Text style={styles.timestamp}>
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </Text>
                    <IconButton icon="chevron-right" size={20} />
                  </View>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                onPress={handleAddEntry}
                style={themedStyles.actionButton}
              >
                <Text style={themedStyles.actionButtonText}>Add Entry</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  entryItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.29)',
  },
  entryContent: {
    flex: 1,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timestamp: {
    opacity: 0.6,
    marginRight: 8,
    fontSize: 13,
  },
}); 