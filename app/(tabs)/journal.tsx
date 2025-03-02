import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, Platform, TouchableOpacity, ScrollView } from 'react-native';
import { Text, useTheme, IconButton, Button, Card } from 'react-native-paper';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import type { JournalModel, JournalEventData } from '@src/models/journal/JournalModel';
import type { JournalEntry as BaseJournalEntry } from '@src/recipes/JournalRecipes';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import CalendarScreen from '../(screens)/calendar';

// Enable debug mode for diagnostics
const DEBUG_MODE = true; // Set to false in production

// Debug function to avoid console pollution in production
function debug(scope: string, message: string, data?: any) {
    if (DEBUG_MODE) {
        console.log(`[Journal:${scope}] ${message}`, data);
    }
}

// Define a local interface that extends the base JournalEntry but allows string data
interface JournalEntry extends Omit<BaseJournalEntry, 'data'> {
    data: string | object;
}

// Diagnostic component for troubleshooting
function DiagnosticPanel({ journalModel, modelState, entriesCount, error }: {
    journalModel: JournalModel | undefined;
    modelState: 'initializing' | 'ready' | 'error';
    entriesCount: number;
    error: Error | null;
}) {
    const [sourcesInfo, setSourcesInfo] = useState<string>('Unknown');
    const [channelInfo, setChannelInfo] = useState<string>('Unknown');
    const [diagExpanded, setDiagExpanded] = useState(false);
    const [diagnostic, setDiagnostic] = useState<string>('');
    const theme = useTheme();
    
    // Get detailed information about the journal model
    useEffect(() => {
        if (!journalModel) {
            setSourcesInfo('JournalModel not available');
            return;
        }
        
        // Access private fields via any cast - for diagnostic purposes only
        const model = journalModel as any;
        if (model.sources) {
            setSourcesInfo(`Sources count: ${model.sources.length}`);
        }
        
        // Check channel manager
        if (model.channelManager) {
            setChannelInfo('ChannelManager available');
        } else {
            setChannelInfo('ChannelManager NOT available');
        }
    }, [journalModel]);
    
    // Don't render in production
    if (!DEBUG_MODE) return null;
    
    const handleManualInit = async () => {
        if (!journalModel) {
            setDiagnostic('JournalModel not available');
            return;
        }
        
        setDiagnostic('Attempting manual initialization...');
        try {
            // Directly call init method
            await journalModel.init();
            setDiagnostic('Manual initialization completed successfully');
        } catch (error) {
            setDiagnostic(`Manual initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
            console.error('Manual init error:', error);
        }
    };
    
    const handleCheckEntries = async () => {
        if (!journalModel) {
            setDiagnostic('JournalModel not available');
            return;
        }
        
        setDiagnostic('Checking entries...');
        try {
            // Try to directly access private methods/fields
            const model = journalModel as any;
            try {
                if (model.loadExistingEntries) {
                    const entries = await model.loadExistingEntries();
                    setDiagnostic(`Found ${entries.length} entries directly`);
                } else {
                    setDiagnostic('loadExistingEntries method not found');
                }
            } catch (entriesError) {
                setDiagnostic(`Failed to load entries: ${entriesError instanceof Error ? entriesError.message : 'Unknown error'}`);
            }
        } catch (error) {
            setDiagnostic(`Check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    };

    const handleCheckChannel = async () => {
        if (!journalModel) {
            setDiagnostic('JournalModel not available');
            return;
        }
        
        setDiagnostic('Checking journal channel...');
        try {
            // Access channel manager directly
            const model = journalModel as any;
            if (!model.channelManager) {
                setDiagnostic('ChannelManager not available');
                return;
            }
            
            try {
                // Check if the channel exists
                const channels = await model.channelManager.channels({ channelId: 'journal' });
                setDiagnostic(`Channel check: Found ${channels.length} journal channels`);
                
                if (channels.length > 0) {
                    // Try to load objects directly
                    try {
                        const objects = await model.channelManager.getObjects({
                            channelId: 'journal',
                            limit: 10
                        });
                        setDiagnostic(`Channel objects: Found ${objects.length} objects in the journal channel`);
                    } catch (objectsError) {
                        setDiagnostic(`Failed to get channel objects: ${objectsError instanceof Error ? objectsError.message : 'Unknown error'}`);
                    }
                } else {
                    // Try to create the channel
                    try {
                        await model.channelManager.createChannel('journal');
                        setDiagnostic('Created journal channel');
                    } catch (createError) {
                        setDiagnostic(`Failed to create channel: ${createError instanceof Error ? createError.message : 'Unknown error'}`);
                    }
                }
            } catch (channelsError) {
                setDiagnostic(`Failed to check channels: ${channelsError instanceof Error ? channelsError.message : 'Unknown error'}`);
            }
        } catch (error) {
            setDiagnostic(`Channel check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    };
    
    const handleInitAndForceReady = async () => {
        if (!journalModel) {
            setDiagnostic('JournalModel not available');
            return;
        }
        
        setDiagnostic('Calling init and forcing ready state...');
        try {
            // First try regular init
            await journalModel.init();
            
            // Force to ready state in case it's still stuck
            (journalModel as any).onStateChange.emit('ready');
            
            setDiagnostic('Init called and forced to ready state');
        } catch (error) {
            setDiagnostic(`Failed with error: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    };
    
    return (
        <Card style={{ margin: 8, backgroundColor: theme.colors.errorContainer }}>
            <Card.Title title="Journal Diagnostics" />
            <Card.Content>
                <Text>Model State: {modelState}</Text>
                <Text>Entries Count: {entriesCount}</Text>
                <Text>Sources: {sourcesInfo}</Text>
                <Text>Channel: {channelInfo}</Text>
                {diagnostic && (
                    <Text style={{ fontWeight: 'bold', marginTop: 8 }}>
                        Diagnostic: {diagnostic}
                    </Text>
                )}
                {error && (
                    <View>
                        <Text style={{ color: theme.colors.error }}>Error: {error.message}</Text>
                        <Text style={{ fontSize: 12 }}>{error.stack}</Text>
                    </View>
                )}
            </Card.Content>
            <Card.Actions style={{ flexWrap: 'wrap' }}>
                <Button onPress={handleManualInit}>
                    Manual Init
                </Button>
                <Button onPress={handleCheckEntries}>
                    Check Entries
                </Button>
                <Button onPress={handleCheckChannel}>
                    Check Channel
                </Button>
                <Button 
                    onPress={() => {
                        // Force emit state change for testing
                        if (journalModel) {
                            console.log('Forcing modelState emit');
                            (journalModel as any).onStateChange.emit('ready');
                        }
                    }}
                >
                    Force Ready
                </Button>
                <Button onPress={handleInitAndForceReady}>
                    Init & Force Ready
                </Button>
                <Button
                    onPress={() => {
                        // Log debug info
                        console.log('JournalModel:', journalModel);
                        console.log('Model state:', modelState);
                        if (journalModel) {
                            console.log('Sources:', (journalModel as any).sources);
                            console.log('Channel manager:', (journalModel as any).channelManager);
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
    const [timeOfEarliestChange, setTimeOfEarliestChange] = useState<Date>(new Date());
    const [error, setError] = useState<Error | null>(null);
    const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [modelState, setModelState] = useState<'initializing' | 'ready' | 'error'>('initializing');

    const handleJournalEvent = useCallback((data: JournalEventData) => {
        debug('handleJournalEvent', `Received ${data.type} event`, data);
        setEntries(current => {
            const newEntries = [...current];
            switch (data.type) {
                case 'add': {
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
        // No longer needed since we handle loading based on model state
        // setIsLoading(false);
    }, []);

    const handleJournalError = useCallback((error: Error) => {
        debug('error', 'Journal error received', error);
        setError(error);
        setIsLoading(false);
        setModelState('error');
    }, []);

    const handleJournalStateChange = useCallback((state: 'initializing' | 'ready' | 'error') => {
        debug('stateChange', `Journal state changed to ${state}`);
        setModelState(state);
        
        // Only set loading false when we have a definitive state
        if (state === 'ready' || state === 'error') {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!instance?.journalModel) {
            return;
        }

        // Set up journal subscriptions
        const unsubscribeUpdated = instance.journalModel.onUpdated.listen(handleJournalEvent);
        const unsubscribeError = instance.journalModel.onError.listen(handleJournalError);
        const unsubscribeStateChange = instance.journalModel.onStateChange.listen(handleJournalStateChange);

        return () => {
            unsubscribeUpdated();
            unsubscribeError();
            unsubscribeStateChange();
        };
    }, [
        instance?.journalModel, 
        handleJournalEvent, 
        handleJournalError, 
        handleJournalStateChange
    ]);

    // Separate useEffect to manage loading state based on entries and model state
    useEffect(() => {
        // If we have entries or the model is ready, we shouldn't be loading
        if (entries.length > 0 || modelState === 'ready' || modelState === 'error') {
            setIsLoading(false);
        }
        
        // Add a timeout to prevent infinite loading
        // This is just a UI safety net, not affecting the actual data loading
        const loadingTimeout = setTimeout(() => {
            if (isLoading && modelState === 'initializing') {
                console.warn('[JournalScreen] Loading timeout reached, forcing UI to show content');
                setIsLoading(false);
            }
        }, 8000); // 8 second UI timeout
        
        return () => clearTimeout(loadingTimeout);
    }, [entries.length, modelState, isLoading]);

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

    if (!isAuthenticated) {
        return <LoadingView message={t('notAuthenticated')} />;
    }

    if (!instance?.journalModel) {
        return <LoadingView message={t('loading')} />;
    }

    if (error) {
        return <ErrorView error={error} onRetry={() => {
            setError(null);
            setIsLoading(true);
            setModelState('initializing');
        }} />;
    }

    // We only show loading if the model is truly in a loading state
    if (isLoading && modelState === 'initializing') {
        return <LoadingView message={t('loading')} />;
    }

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
            <DiagnosticPanel
                journalModel={instance?.journalModel}
                modelState={modelState}
                entriesCount={entries.length}
                error={error}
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