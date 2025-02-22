import React, { useState, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Card, List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import type { JournalEntry } from '@/recipes/JournalRecipes';

/**
 * Component for displaying recent journal entries in a collapsible card on the home screen
 */
export function JournalCard() {
    const [expanded, setExpanded] = useState(true);
    const theme = useTheme();
    const { model } = useModel();
    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Check if journal is ready
    const isJournalReady = model?.journalModel?.state.currentState === 'Initialised';

    // Load journal entries when model changes
    React.useEffect(() => {
        if (!isJournalReady) {
            console.log('[JournalCard] Journal not ready');
            return;
        }

        let mounted = true;
        setIsLoading(true);

        model.journalModel.getEntries().then(loadedEntries => {
            if (mounted) {
                setEntries(loadedEntries);
                setIsLoading(false);
            }
        }).catch(error => {
            console.error('[JournalCard] Failed to load entries:', error);
            if (mounted) {
                setIsLoading(false);
            }
        });

        // Set up event listener for updates
        const unsubscribeUpdated = model.journalModel.onJournalUpdated.listen(event => {
            if (!mounted) return;
            setEntries(current => {
                switch (event.type) {
                    case 'add': {
                        const newEntries = [...current];
                        const index = newEntries.findIndex(e => e.name === event.entry.name);
                        if (index === -1) {
                            newEntries.push(event.entry);
                        } else {
                            newEntries[index] = event.entry;
                        }
                        return newEntries.sort((a, b) => b.timestamp - a.timestamp);
                    }
                    case 'update': {
                        return current.map(entry => 
                            entry.name === event.entry.name ? event.entry : entry
                        );
                    }
                    case 'delete': {
                        return current.filter(entry => entry.name !== event.entry.name);
                    }
                    default:
                        return current;
                }
            });
        });

        return () => {
            mounted = false;
            unsubscribeUpdated();
        };
    }, [isJournalReady, model?.journalModel]);

    const handleEntryPress = useCallback((entryName: string) => {
        router.push(`/journal/${entryName}`);
    }, []);

    const handleAddEntry = useCallback(() => {
        router.push('/journal/new');
    }, []);

    const formatEntryData = useCallback((data: object | string): string => {
        return typeof data === 'string' ? data : JSON.stringify(data);
    }, []);

    if (!isJournalReady || isLoading) {
        return null; // Don't show card while loading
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
                                    key={entry.name}
                                    title={new Date(entry.timestamp).toLocaleDateString()}
                                    description={formatEntryData(entry.data)}
                                    right={(props) => (
                                        <View style={styles.rightContent}>
                                            <Text style={styles.timestamp}>
                                                {new Date(entry.timestamp).toLocaleTimeString()}
                                            </Text>
                                            <IconButton {...props} icon="chevron-right" />
                                        </View>
                                    )}
                                    onPress={() => handleEntryPress(entry.name)}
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