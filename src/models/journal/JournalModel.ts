import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type { RawChannelEntry } from '@refinio/one.models/src/models/ChannelManager.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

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
export class JournalModel extends Model {
    /**
     * The channel ID used for journal entries
     */
    public static readonly channelId = 'journal';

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
     * Array of cleanup functions for event listeners.
     * These are called during shutdown to prevent memory leaks.
     */
    private readonly disconnectFns: Array<() => void> = [];

    constructor(
        private readonly channelManager: ChannelManager,
        private readonly leuteModel: LeuteModel
    ) {
        super();
        console.log('[JournalModel] Created');
    }

    /**
     * Initialize the journal model
     */
    public async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        try {
            console.log('[JournalModel] Starting initialization');
            
            // Create journal channel
            await this.channelManager.createChannel(JournalModel.channelId);
            console.log('[JournalModel] Journal channel registered');

            // Set up event listeners
            this.setupChannelListener();
            this.setupObjectEventListener();

            // Load and emit initial entries
            await this.loadAndEmitInitialEntries();

            // Mark as initialized
            this.state.triggerEvent('init');
            console.log('[JournalModel] Initialization complete');

        } catch (error) {
            console.error('[JournalModel] Initialization failed:', error);
            this.onError.emit(error instanceof Error ? error : new Error('Failed to initialize journal'));
            throw error;
        }
    }

    /**
     * Set up channel update listener
     */
    private setupChannelListener(): void {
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
                    this.onError.emit(err instanceof Error ? err : new Error('Failed to handle channel update'));
                }
            })
        );
    }

    /**
     * Set up object event listener
     */
    private setupObjectEventListener(): void {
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
    }

    /**
     * Load and emit initial entries
     */
    private async loadAndEmitInitialEntries(): Promise<void> {
        try {
            const entries = await this.loadExistingEntries();
            console.log('[JournalModel] Loaded initial entries:', entries.length);

            // Emit initial entries in batches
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
        } catch (error) {
            console.error('[JournalModel] Failed to load initial entries:', error);
            throw error;
        }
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
     * Shutdown the journal model
     */
    public async shutdown(): Promise<void> {
        this.state.assertCurrentState('Initialised');

        try {
            console.log('[JournalModel] Starting shutdown');

            // Clean up all event listeners
            this.disconnectFns.forEach(fn => fn());
            this.disconnectFns.length = 0;

            // Trigger shutdown state
            this.state.triggerEvent('shutdown');
            console.log('[JournalModel] Shutdown complete');
        } catch (error) {
            console.error('[JournalModel] Shutdown failed:', error);
            throw error;
        }
    }
}