import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { Colors } from '@src/constants/Colors';
import { useTranslation } from 'react-i18next';
import type { JournalModel, JournalEventData, JournalEntry } from '../../src/digionko/model/journal/JournalModel';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';

// Debug helper
const debug = (method: string, message: string, data?: any) => {
    console.log(`[JournalScreen:${method}] ${message}`, data ? data : '');
};

export default function JournalScreen() {
    debug('render', 'Component rendering');
    const { instance, isAuthenticated } = useInstance();
    const { t } = useTranslation();
    
    debug('render', 'Initial state', {
        hasInstance: !!instance,
        isAuthenticated,
        authState: instance?.one?.authState?.currentState,
        hasJournalModel: !!instance?.journalModel,
        hasAuthState: !!instance?.one?.authState,
        modelKeys: instance ? Object.keys(instance) : [],
        oneKeys: instance?.one ? Object.keys(instance.one) : []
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
    }, []);

    const handleJournalError = useCallback((err: Error) => {
        debug('handleJournalError', 'Journal error received', err);
        setError(err);
    }, []);

    useEffect(() => {
        if (!instance) return;

        debug('Setting up journal subscriptions');
        const subscriptions = [
            instance.journalModel.onUpdated(() => {}, (data: JournalEventData) => {
                debug('Journal updated', data);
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
            }),
            instance.journalModel.onError(() => {}, (error: Error) => {
                debug('Journal error', error);
                setError(error);
            })
        ];

        return () => {
            debug('Cleaning up journal subscriptions');
            subscriptions.forEach(unsubscribe => unsubscribe());
        };
    }, [instance]);

    const renderItem = ({ item }: { item: JournalEntry }) => (
        <View style={styles.entryContainer}>
            <Text variant="bodySmall" style={styles.timestamp}>
                {new Date(item.timestamp).toLocaleString()}
            </Text>
            <Text variant="titleMedium" style={styles.type}>
                {item.type}
            </Text>
            <Text variant="bodyMedium" style={styles.data}>
                {JSON.stringify(item.data, null, 2)}
            </Text>
        </View>
    );

    // Wait for auth state
    if (!instance?.one?.authState?.currentState) {
        debug('render', 'Waiting for auth state', {
            hasInstance: !!instance,
            hasOne: !!instance?.one,
            hasAuthState: !!instance?.one?.authState,
            currentState: instance?.one?.authState?.currentState
        });
        return <LoadingView message={t('common.loading')} />;
    }

    // Check authentication
    if (!isAuthenticated) {
        debug('render', 'Not authenticated');
        return (
            <View style={styles.container}>
                <Text variant="bodyLarge" style={styles.emptyText}>
                    {t('errors.notLoggedIn')}
                </Text>
            </View>
        );
    }

    // Handle errors
    if (error) {
        debug('render', 'Showing error state', error);
        return <ErrorView error={error} onRetry={() => setError(null)} />;
    }

    debug('render', 'Rendering journal list', { entriesCount: entries.length });
    return (
        <View style={styles.container}>
            <FlatList
                data={entries}
                renderItem={renderItem}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.list}
                ListEmptyComponent={
                    <View style={styles.emptyContainer}>
                        <Text variant="bodyLarge" style={styles.emptyText}>
                            {t('journal.noEntries')}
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
        backgroundColor: Colors.light.background,
    },
    list: {
        flexGrow: 1,
    },
    entryContainer: {
        padding: 16,
        marginBottom: 8,
        borderRadius: 8,
        backgroundColor: Colors.light.card,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
    },
    timestamp: {
        color: Colors.light.textSecondary,
        marginBottom: 4,
    },
    type: {
        color: Colors.light.text,
        marginBottom: 8,
    },
    data: {
        color: Colors.light.text,
    },
    emptyContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
    },
    emptyText: {
        textAlign: 'center',
        color: Colors.light.textSecondary,
    },
}); 