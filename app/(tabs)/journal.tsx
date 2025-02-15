import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, Platform } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import type { JournalEventData } from '@src/models/journal/JournalModel';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { Order } from '@refinio/one.models/lib/models/ChannelManager';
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

    // Load initial entries
    useEffect(() => {
        if (!instance?.journalModel || instance.journalModel.state.currentState !== 'Initialised') {
            debug('useEffect', 'Journal model not ready');
            return;
        }

        let mounted = true;
        setIsLoading(true);

        const loadEntries = async () => {
            try {
                debug('loadEntries', 'Loading initial entries');
                const loadedEntries: JournalEntry[] = [];
                const iterator = instance.channelManager.objectIterator({ 
                    channelId: 'journal',
                    count: 1000,
                    orderBy: Order.Descending
                });
                
                for await (const entry of iterator) {
                    if (!mounted) break;
                    if (entry.data.$type$ === 'JournalEntry') {
                        loadedEntries.push(entry.data as JournalEntry);
                    }
                }

                if (mounted) {
                    loadedEntries.sort((a, b) => b.timestamp - a.timestamp);
                    setEntries(loadedEntries);
                    setIsLoading(false);
                }
            } catch (err) {
                debug('loadEntries', 'Failed to load entries', err);
                if (mounted) {
                    setError(err instanceof Error ? err : new Error('Failed to load entries'));
                    setIsLoading(false);
                }
            }
        };

        loadEntries();

        return () => {
            mounted = false;
        };
    }, [instance?.journalModel]);

    const handleJournalEvent = useCallback((data: JournalEventData) => {
        debug('handleJournalEvent', `Received ${data.type} event`, data);
        setEntries(current => {
            switch (data.type) {
                case 'add': {
                    const newEntries = [...current];
                    const index = newEntries.findIndex(e => e.id === data.entry.id);
                    if (index === -1) {
                        newEntries.push(data.entry);
                    } else {
                        newEntries[index] = data.entry;
                    }
                    return newEntries.sort((a, b) => b.timestamp - a.timestamp);
                }
                case 'update': {
                    return current.map(entry => 
                        entry.id === data.entry.id ? data.entry : entry
                    );
                }
                case 'delete': {
                    return current.filter(entry => entry.id !== data.entry.id);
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

    useEffect(() => {
        if (!instance?.journalModel || instance.journalModel.state.currentState !== 'Initialised') {
            debug('useEffect', 'Journal model not ready for subscriptions');
            return;
        }

        debug('useEffect', 'Setting up journal subscriptions');
        const unsubscribeUpdated = instance.journalModel.onUpdated.listen(handleJournalEvent);
        const unsubscribeError = instance.journalModel.onError.listen(handleJournalError);

        return () => {
            debug('useEffect', 'Cleaning up journal subscriptions');
            unsubscribeUpdated();
            unsubscribeError();
        };
    }, [instance?.journalModel, handleJournalEvent, handleJournalError]);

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

    if (!instance?.journalModel || instance.journalModel.state.currentState !== 'Initialised') {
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
                keyExtractor={(item: JournalEntry) => item.id || item.timestamp.toString()}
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