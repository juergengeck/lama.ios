import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type { RawChannelEntry } from '@refinio/one.models/src/models/ChannelManager.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';

/**
 * Event data structure for journal updates.
 * This follows the standard event pattern used in one.core,
 * providing type information about what changed and how.
 */
export interface JournalEventData {
    type: 'add' | 'update' | 'delete';
    entry: JournalEntry;
    source?: string;
}

/**
 * Model for managing journal entries using one.core's channel system.
 * This model provides a high-level interface for working with journal entries,
 * handling all the complexity of channel management and object storage.
 */
export class JournalModel {
    /**
     * Event emitted when journal entries are added, updated, or deleted.
     * Consumers should listen to this event to update their views.
     */
    public readonly onUpdated = new OEvent<(data: JournalEventData) => void>();

    /**
     * Event emitted when an error occurs during journal operations.
     * Consumers should listen to this event to handle error states.
     */
    public readonly onError = new OEvent<(error: Error) => void>();

    /**
     * Event emitted when the journal model's state changes.
     * Used to track initialization progress and error states.
     */
    public readonly onStateChange = new OEvent<(state: 'initializing' | 'ready' | 'error') => void>();
    
    private readonly channelManager: ChannelManager;
    private state: 'initializing' | 'ready' | 'error' = 'initializing';
    
    /**
     * Array of cleanup functions for event listeners.
     * These are called during shutdown to prevent memory leaks.
     */
    private disconnectFns: Array<() => void> = [];

    constructor(channelManager: ChannelManager) {
        this.channelManager = channelManager;
    }

    public async init(): Promise<void> {
        try {
            this.setState('initializing');
            console.log('[JournalModel] Starting initialization');

            /**
             * Subscribe to channel updates from one.core.
             * Note: We only process updates for the 'journal' channel.
             * The update handler converts raw channel entries to JournalEventData
             * and emits them through our onUpdated event.
             */
            this.disconnectFns.push(
                this.channelManager.onUpdated(async (_, channelId, __, ___, data) => {
                    if (channelId !== 'journal') return;
                    
                    try {
                        // Load objects for each entry
                        const entries = await Promise.all(
                            data.map(async (d: RawChannelEntry & {isNew: boolean}) => {
                                const obj = await getObject(d.dataHash);
                                if (obj.$type$ === 'JournalEntry') {
                                    return {
                                        type: d.isNew ? 'add' : 'update',
                                        entry: obj as JournalEntry,
                                        source: 'channel'
                                    } as JournalEventData;
                                }
                                return null;
                            })
                        );

                        // Emit valid entries
                        entries
                            .filter((e): e is JournalEventData => e !== null)
                            .forEach(entry => {
                                this.onUpdated.emit(entry);
                            });
                    } catch (err) {
                        console.error('[JournalModel] Error handling channel update:', err);
                        this.handleError(err instanceof Error ? err : new Error('Failed to handle channel update'));
                    }
                })
            );

            /**
             * Subscribe to object events for new journal entries.
             * Note: We use '*' as the type filter and check $type$ in the callback
             * because JournalEntry is not properly registered in OneVersionedObjectInterfaces.
             * This is a workaround for the type system limitation while still maintaining
             * runtime type safety.
             */
            this.disconnectFns.push(
                objectEvents.onNewVersion(
                    result => {
                        if (result.obj.$type$ === 'JournalEntry') {
                            this.onUpdated.emit({
                                type: 'add',
                                entry: result.obj as JournalEntry,
                                source: 'object'
                            });
                        }
                    },
                    'JournalModel: New journal entry',
                    '*'  // Listen for all types since we filter in the callback
                )
            );

            // Load and emit initial entries
            const entries = await this.loadExistingEntries();
            console.log('[JournalModel] Loaded initial entries:', entries.length);

            /**
             * Emit initial entries in batches to avoid overwhelming the UI.
             * This is especially important for large journals where emitting
             * all entries at once could cause performance issues.
             */
            const batchSize = 10;
            for (let i = 0; i < entries.length; i += batchSize) {
                const batch = entries.slice(i, i + batchSize);
                batch.forEach(entry => {
                    this.onUpdated.emit({
                        type: 'add',
                        entry,
                        source: 'initial'
                    });
                });
                // Small delay between batches to allow UI updates
                if (i + batchSize < entries.length) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                }
            }

            this.setState('ready');
            console.log('[JournalModel] Initialization complete');
        } catch (error) {
            console.error('[JournalModel] Initialization failed:', error);
            this.handleError(error instanceof Error ? error : new Error('Failed to initialize journal'));
            throw error;
        }
    }

    public async shutdown(): Promise<void> {
        // Clean up all event listeners to prevent memory leaks
        this.disconnectFns.forEach(fn => fn());
        this.disconnectFns = [];
    }

    /**
     * Load all existing entries from the journal channel.
     * This uses the channel's object iterator to efficiently
     * stream entries without loading them all into memory at once.
     */
    private async loadExistingEntries(): Promise<JournalEntry[]> {
        try {
            const entries: JournalEntry[] = [];
            const iterator = this.channelManager.objectIterator({ channelId: 'journal' });
            
            for await (const entry of iterator) {
                if (entry.data.$type$ === 'JournalEntry') {
                    entries.push(entry.data as JournalEntry);
                }
            }
            
            // Sort by timestamp descending (newest first)
            return entries.sort((a, b) => b.timestamp - a.timestamp);
        } catch (error) {
            console.error('[JournalModel] Failed to load existing entries:', error);
            throw error;
        }
    }

    /**
     * Update the model's state and notify listeners.
     * This is used to track initialization progress and error states.
     */
    private setState(newState: 'initializing' | 'ready' | 'error'): void {
        if (this.state !== newState) {
            console.log('[JournalModel] State change:', this.state, '->', newState);
            this.state = newState;
            this.onStateChange.emit(newState);
        }
    }

    /**
     * Handle errors by updating state and notifying listeners.
     * This ensures consistent error handling throughout the model.
     */
    private handleError(error: Error): void {
        console.error('[JournalModel] Error:', error);
        this.setState('error');
        this.onError.emit(error);
    }
}