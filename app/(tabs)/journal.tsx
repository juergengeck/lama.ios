import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, Platform } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import type { JournalModel, JournalEventData, JournalEntry } from '@src/models/journal/JournalModel';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';

// Debug helper
const debug = (method: string, message: string, data?: any) => {
    console.log(`[JournalScreen:${method}] ${message}`, data ? data : '');
};

export default function JournalScreen() {
    debug('render', 'Component rendering');
    const { instance, isAuthenticated } = useInstance();
    const { t } = useTranslation('journal');
    const theme = useTheme();
    
    debug('render', 'Initial state', {
        hasInstance: !!instance,
        isAuthenticated,
        hasJournalModel: !!instance?.journalModel,
        modelKeys: instance ? Object.keys(instance) : []
    });
    
    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [timeOfEarliestChange, setTimeOfEarliestChange] = useState<Date>(new Date());
    const [error, setError] = useState<Error | null>(null);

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
        setTimeOfEarliestChange(new Date());
    }, []);

    const handleJournalError = useCallback((error: Error) => {
        debug('handleJournalError', 'Journal error received', error);
        setError(error);
    }, []);

    useEffect(() => {
        if (!instance?.journalModel) {
            debug('useEffect', 'No journal model available');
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

    const renderItem = ({ item }: { item: JournalEntry }) => (
        <View style={[styles.entryContainer, { 
            backgroundColor: theme.colors.surface,
            shadowColor: theme.dark ? 'transparent' : '#000'
        }]}>
            <Text style={[styles.entryTitle, { color: theme.colors.onSurface }]}>
                {item.type}
            </Text>
            <Text style={[styles.entryTimestamp, { color: theme.colors.onSurfaceVariant }]}>
                {new Date(item.timestamp).toLocaleString()}
            </Text>
            <Text style={[styles.entryData, { color: theme.colors.onSurface }]}>
                {JSON.stringify(item.data, null, 2)}
            </Text>
        </View>
    );

    if (!isAuthenticated) {
        return <LoadingView message={t('notAuthenticated')} />;
    }

    if (!instance?.journalModel) {
        return <LoadingView message={t('loading')} />;
    }

    if (error) {
        return <ErrorView error={error} onRetry={() => setError(null)} />;
    }

    return (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
            <FlatList
                data={entries}
                renderItem={renderItem}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                    <View style={styles.emptyContainer}>
                        <Text style={[styles.emptyText, { color: theme.colors.onSurfaceVariant }]}>
                            {t('noEntries')}
                        </Text>
                    </View>
                }
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 16,
    },
    listContent: {
        flexGrow: 1,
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