import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { Text, useTheme, IconButton } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import type { JournalModel, JournalEventData } from '@src/models/journal/JournalModel';
import type { JournalEntry as BaseJournalEntry } from '@src/recipes/JournalRecipes';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import CalendarScreen from '../(screens)/calendar';

// Define a local interface that extends the base JournalEntry but allows string data
interface JournalEntry extends Omit<BaseJournalEntry, 'data'> {
    data: string | object;
}

// Debug helper with more detailed information
const debug = (method: string, message: string, data?: any) => {
    console.log(`[JournalScreen:${method}] ${message}`, data ? JSON.stringify(data, null, 2) : '');
};

export default function JournalScreen() {
    debug('render', 'Component rendering');
    const { instance, isAuthenticated } = useInstance();
    const { t } = useTranslation('journal');
    const theme = useTheme();
    const router = useRouter();
    
    // More detailed debug info about the instance
    debug('render', 'Instance state', {
        hasInstance: !!instance,
        isAuthenticated,
        hasJournalModel: !!instance?.journalModel,
        modelKeys: instance ? Object.keys(instance) : []
    });

    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [timeOfEarliestChange, setTimeOfEarliestChange] = useState<Date>(new Date());
    const [error, setError] = useState<Error | null>(null);
    const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
    const [isLoading, setIsLoading] = useState<boolean>(true);

    // Debug loading state changes
    useEffect(() => {
        debug('loadingState', `Loading state changed to: ${isLoading}`);
    }, [isLoading]);

    const handleJournalEvent = useCallback((data: JournalEventData) => {
        debug('handleJournalEvent', `Received ${data.type} event`, data);
        setEntries(current => {
            const newEntries = [...current];
            switch (data.type) {
                case 'add': {
                    const index = newEntries.findIndex(e => e.id === data.entry.id);
                    if (index === -1) {
                        newEntries.push(data.entry);
                        debug('handleJournalEvent', 'Added new entry', data.entry);
                    } else {
                        newEntries[index] = data.entry;
                        debug('handleJournalEvent', 'Updated existing entry', data.entry);
                    }
                    return newEntries.sort((a, b) => b.timestamp - a.timestamp);
                }
                case 'update': {
                    debug('handleJournalEvent', 'Updating entry', data.entry);
                    return current.map(entry => 
                        entry.id === data.entry.id ? data.entry : entry
                    );
                }
                case 'delete': {
                    debug('handleJournalEvent', 'Deleting entry', data.entry);
                    return current.filter(entry => entry.id !== data.entry.id);
                }
                default:
                    return current;
            }
        });
        setTimeOfEarliestChange(new Date());
        setIsLoading(false);
    }, []);

    const handleJournalError = useCallback((error: Error) => {
        debug('handleJournalError', 'Journal error received', error);
        setError(error);
        setIsLoading(false);
    }, []);

    const handleJournalStateChange = useCallback((state: 'initializing' | 'ready' | 'error') => {
        debug('handleJournalStateChange', `Journal state changed to ${state}`);
        if (state === 'ready') {
            debug('handleJournalStateChange', 'Journal is ready, setting isLoading to false');
            setIsLoading(false);
        } else if (state === 'error') {
            debug('handleJournalStateChange', 'Journal is in error state, setting isLoading to false');
            setIsLoading(false);
        } else {
            debug('handleJournalStateChange', 'Journal is initializing');
        }
    }, []);

    useEffect(() => {
        debug('useEffect', 'Journal effect running', {
            hasJournalModel: !!instance?.journalModel,
            entriesCount: entries.length,
            isLoading
        });

        if (!instance?.journalModel) {
            debug('useEffect', 'No journal model available, returning early');
            return;
        }

        // Log journal model availability
        debug('useEffect', 'Journal model available', {
            hasModel: !!instance.journalModel,
            hasOnUpdated: !!instance.journalModel.onUpdated,
            hasOnError: !!instance.journalModel.onError,
            hasOnStateChange: !!instance.journalModel.onStateChange
        });

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const existingEntry = entries.find(entry => {
            const entryDate = new Date(entry.timestamp);
            entryDate.setHours(0, 0, 0, 0);
            return entryDate.getTime() === today.getTime();
        });

        if (!existingEntry) {
            debug('useEffect', 'Creating dummy entry for today');
            const newEntry: JournalEntry = {
                $type$: 'JournalEntry',
                id: `entry-${today.getTime()}`,
                timestamp: today.getTime(),
                type: 'Daily Entry',
                data: 'No incidents reported.',
            };
            setEntries(current => [...current, newEntry].sort((a, b) => b.timestamp - a.timestamp));
        }

        debug('useEffect', 'Setting up journal subscriptions');
        const unsubscribeUpdated = instance.journalModel.onUpdated.listen(handleJournalEvent);
        const unsubscribeError = instance.journalModel.onError.listen(handleJournalError);
        const unsubscribeStateChange = instance.journalModel.onStateChange.listen(handleJournalStateChange);

        // Set initial entries if available
        if (entries.length === 0) {
            debug('useEffect', 'No entries, creating dummy entry');
            // Create a dummy entry to show something immediately
            setEntries([{
                $type$: 'JournalEntry',
                id: `entry-${today.getTime()}`,
                timestamp: today.getTime(),
                type: 'Daily Entry',
                data: 'No incidents reported.',
            }]);
            
            // Force loading to false after a short delay if we have a dummy entry
            setTimeout(() => {
                debug('useEffect', 'Forcing loading state to false after timeout');
                setIsLoading(false);
            }, 1000);
        }

        // Force loading to false after a reasonable timeout
        const forceLoadingTimeout = setTimeout(() => {
            debug('useEffect', 'Force timeout reached, setting isLoading to false');
            setIsLoading(false);
        }, 3000);

        return () => {
            debug('useEffect', 'Cleaning up journal subscriptions');
            unsubscribeUpdated();
            unsubscribeError();
            unsubscribeStateChange();
            clearTimeout(forceLoadingTimeout);
        };
    }, [instance?.journalModel, entries, handleJournalEvent, handleJournalError, handleJournalStateChange]);

    const renderItem = ({ item }: { item: JournalEntry }) => (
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
    );

    const toggleView = () => {
        if (viewMode === 'list') {
            router.push('/(screens)/calendar');
        } else {
            router.back();
        }
    };

    // Debug render conditions
    debug('render', 'Render conditions', {
        isAuthenticated,
        hasJournalModel: !!instance?.journalModel,
        hasError: !!error,
        isLoading,
        entriesCount: entries.length,
        shouldShowLoading: isLoading && entries.length === 0
    });

    if (!isAuthenticated) {
        debug('render', 'Not authenticated, showing loading view');
        return <LoadingView message={t('notAuthenticated')} />;
    }

    if (!instance?.journalModel) {
        debug('render', 'No journal model, showing loading view');
        return <LoadingView message={t('loading')} />;
    }

    if (error) {
        debug('render', 'Error occurred, showing error view', error);
        return <ErrorView error={error} onRetry={() => setError(null)} />;
    }

    // Modified condition to prevent infinite spinner
    if (isLoading && entries.length === 0) {
        debug('render', 'Loading and no entries, showing loading view');
        return <LoadingView message={t('loading')} />;
    }

    debug('render', 'Rendering journal list with entries', { count: entries.length });
    return (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
            {entries.length === 0 ? (
                <View style={[styles.emptyContainer, { backgroundColor: theme.colors.background }]}>
                    <Text style={[styles.emptyText, { color: theme.colors.onBackground }]}>
                        {t('noEntries')}
                    </Text>
                </View>
            ) : (
                <FlatList
                    data={entries}
                    renderItem={renderItem}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={styles.listContent}
                />
            )}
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