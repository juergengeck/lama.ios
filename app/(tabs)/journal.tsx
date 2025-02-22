import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, Platform } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import type { JournalEventData } from '@src/models/journal/JournalModel';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';

// Debug helper
const debug = (method: string, message: string, data?: any) => {
    console.log(`[JournalScreen:${method}] ${message}`, data ? data : '');
};

export default function JournalScreen() {
    const { instance } = useInstance();
    const { t } = useTranslation('journal');
    const theme = useTheme();
    
    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [error, setError] = useState<Error | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Check if journal is ready
    const isJournalReady = instance?.journalModel?.state.currentState === 'Initialised';

    // Load initial entries
    useEffect(() => {
        if (!isJournalReady) {
            debug('useEffect', 'Journal not ready');
            return;
        }

        let mounted = true;
        setIsLoading(true);

        // Get entries from journal model
        instance.journalModel.getEntries().then(loadedEntries => {
            if (mounted) {
                setEntries(loadedEntries);
                setIsLoading(false);
            }
        }).catch(err => {
            debug('loadEntries', 'Failed to load entries', err);
            if (mounted) {
                setError(err instanceof Error ? err : new Error('Failed to load entries'));
                setIsLoading(false);
            }
        });

        return () => {
            mounted = false;
        };
    }, [isJournalReady, instance?.journalModel]);

    const handleJournalEvent = useCallback((data: JournalEventData) => {
        debug('handleJournalEvent', `Received ${data.type} event`, data);
        setEntries(current => {
            switch (data.type) {
                case 'add': {
                    const newEntries = [...current];
                    const index = newEntries.findIndex(e => e.name === data.entry.name);
                    if (index === -1) {
                        newEntries.push(data.entry);
                    } else {
                        newEntries[index] = data.entry;
                    }
                    return newEntries.sort((a, b) => b.timestamp - a.timestamp);
                }
                case 'update': {
                    return current.map(entry => 
                        entry.name === data.entry.name ? data.entry : entry
                    );
                }
                case 'delete': {
                    return current.filter(entry => entry.name !== data.entry.name);
                }
                default:
                    return current;
            }
        });
    }, []);

    const handleJournalError = useCallback((error: Error) => {
        debug('handleJournalError', 'Journal error received', error);
        setError(error);
    }, []);

    // Set up journal event subscriptions
    useEffect(() => {
        if (!isJournalReady) {
            debug('useEffect', 'Journal not ready for subscriptions');
            return;
        }

        debug('useEffect', 'Setting up journal subscriptions');
        const unsubscribeUpdated = instance.journalModel.onJournalUpdated.listen(handleJournalEvent);
        const unsubscribeError = instance.journalModel.onError.listen(handleJournalError);

        return () => {
            debug('useEffect', 'Cleaning up journal subscriptions');
            unsubscribeUpdated();
            unsubscribeError();
        };
    }, [isJournalReady, instance?.journalModel, handleJournalEvent, handleJournalError]);

    const renderItem = useCallback(({ item }: { item: JournalEntry }) => (
        <View style={[styles.entryContainer, { 
            backgroundColor: theme.colors.surface,
            shadowColor: theme.dark ? 'transparent' : '#000'
        }]}>
            <Text style={[styles.entryTitle, { color: theme.colors.onSurface }]}>
                {new Date(item.timestamp).toLocaleDateString()}
            </Text>
            <Text style={[styles.entryData, { color: theme.colors.onSurfaceVariant }]}>
                {typeof item.data === 'string' ? item.data : JSON.stringify(item.data)}
            </Text>
        </View>
    ), [theme.colors]);

    const renderEmptyComponent = useCallback(() => (
        <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: theme.colors.onSurfaceVariant }]}>
                {t('noEntries')}
            </Text>
        </View>
    ), [theme.colors, t]);

    if (!isJournalReady) {
        return <LoadingView message={t('loading')} />;
    }

    if (error) {
        return <ErrorView error={error} onRetry={() => setError(null)} />;
    }

    if (isLoading) {
        return <LoadingView message={t('loading')} />;
    }

    return (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
            <FlatList
                data={entries}
                renderItem={renderItem}
                keyExtractor={(item: JournalEntry) => item.name}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={renderEmptyComponent}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    listContent: {
        flexGrow: 1,
        paddingHorizontal: 16,
    },
    entryContainer: {
        padding: 16,
        marginBottom: 8,
        borderRadius: 8,
        elevation: 2,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
    },
    entryTitle: {
        marginBottom: 8,
    },
    entryTimestamp: {
        marginBottom: 4,
    },
    entryData: {
        fontFamily: Platform.select({
            ios: 'Menlo',
            android: 'monospace',
        }),
    },
    emptyContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
    },
    emptyText: {
        textAlign: 'center',
    },
}); 