import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Text, useTheme, IconButton, Button, Card } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import CalendarScreen from '../(screens)/calendar';

// Simple diagnostic component
function DiagnosticPanel({ journalModel }: { journalModel: any }) {
    return (
        <Card style={{ marginBottom: 10 }}>
            <Card.Title title="Journal Diagnostics" />
            <Card.Actions>
                <Button
                    onPress={() => {
                        console.log('JournalModel:', journalModel);
                        if (journalModel) {
                            console.log('Channel manager:', journalModel.channelManager);
                        }
                    }}
                >
                    Log Debug
                </Button>
            </Card.Actions>
        </Card>
    );
}

export default function JournalScreen() {
    const { instance, isAuthenticated } = useInstance();
    const { t } = useTranslation('journal');
    const theme = useTheme();
    const router = useRouter();

    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [error, setError] = useState<Error | null>(null);
    const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
    const [modelState, setModelState] = useState<'initializing' | 'ready' | 'error'>('initializing');

    // Handle journal update (called when journal data changes)
    const handleJournalUpdate = useCallback((timeOfChange: Date) => {
        console.log(`[JournalScreen] Journal updated at ${timeOfChange.toISOString()}`);
        // At this point we would typically fetch the latest entries
        // For now just log the update time
    }, []);

    // Handle errors
    const handleError = useCallback((error: Error) => {
        console.error('[JournalScreen] Error:', error);
        setError(error);
        setModelState('error');
    }, []);

    // Set up event handlers when model is available
    useEffect(() => {
        if (!instance?.journalModel) {
            console.log('[JournalScreen] No journalModel available');
            return;
        }

        console.log('[JournalScreen] Setting up journal subscriptions');
        
        // Set up event listeners
        const unsubscribeUpdated = instance.journalModel.onUpdated.listen(handleJournalUpdate);
        
        // Check if journal model is already initialized, don't try to initialize it
        try {
            // Check the model's state instead of trying to initialize it
            const modelStateValue = instance.journalModel.state?.currentState;
            console.log(`[JournalScreen] Journal model state: ${modelStateValue}`);
            
            if (modelStateValue === 'Initialised') {
                console.log('[JournalScreen] Journal model already initialized');
                setModelState('ready');
            } else {
                // Wait for the model to be initialized by AppModel
                console.log('[JournalScreen] Waiting for journal model to be initialized');
                // Listen for state changes
                const checkModelReady = () => {
                    const currentState = instance.journalModel.state?.currentState;
                    if (currentState === 'Initialised') {
                        console.log('[JournalScreen] Journal model became ready');
                        setModelState('ready');
                    } else {
                        setTimeout(checkModelReady, 500);
                    }
                };
                checkModelReady();
            }
        } catch (error) {
            console.error('[JournalScreen] Error checking journal model state:', error);
            handleError(error);
        }

        return () => {
            console.log('[JournalScreen] Cleaning up subscriptions');
            unsubscribeUpdated();
        };
    }, [instance?.journalModel, handleJournalUpdate, handleError]);

    const renderItem = useCallback(({ item }: { item: JournalEntry }) => {
        return (
            <Card style={styles.card}>
                <Card.Title 
                    title={String(item.data).substring(0, 30)}
                    subtitle={new Date(item.timestamp).toLocaleString()}
                />
            </Card>
        );
    }, []);

    const handleAddEntry = useCallback(() => {
        const newEntry = {
            id: `entry-${Date.now()}`,
            timestamp: Date.now(),
            data: { text: `Entry at ${new Date().toLocaleString()}` },
            $type$: 'JournalEntry',
            type: 'note'
        } as JournalEntry;
        
        setEntries(current => [...current, newEntry].sort((a, b) => b.timestamp - a.timestamp));
    }, []);

    if (!isAuthenticated) {
        return <Text style={{ padding: 20 }}>Please log in to access journal</Text>;
    }

    if (modelState === 'error' && error) {
        return <ErrorView error={error} />;
    }

    if (modelState === 'initializing') {
        return <LoadingView message="Loading journal..." />;
    }

    return (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
            <DiagnosticPanel journalModel={instance?.journalModel} />
            
            <View style={styles.header}>
                <Text style={styles.title}>{t('title')}</Text>
                <View style={styles.viewToggle}>
                    <IconButton 
                        icon="format-list-bulleted" 
                        size={24}
                        onPress={() => setViewMode('list')}
                    />
                    <IconButton 
                        icon="calendar" 
                        size={24}
                        onPress={() => setViewMode('calendar')}
                    />
                </View>
            </View>
            
            {viewMode === 'list' ? (
                <>
                    <Button 
                        mode="contained" 
                        onPress={handleAddEntry}
                        style={styles.addButton}
                    >
                        Add Test Entry
                    </Button>
                    {entries.length === 0 ? (
                        <View style={styles.emptyState}>
                            <Text>{t('no_entries')}</Text>
                        </View>
                    ) : (
                        <FlatList
                            data={entries}
                            keyExtractor={item => item.id}
                            renderItem={renderItem}
                            contentContainerStyle={styles.list}
                        />
                    )}
                </>
            ) : (
                <CalendarScreen />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
    },
    viewToggle: {
        flexDirection: 'row',
    },
    list: {
        padding: 16,
    },
    card: {
        marginBottom: 16,
    },
    emptyState: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    addButton: {
        margin: 16,
    },
}); 