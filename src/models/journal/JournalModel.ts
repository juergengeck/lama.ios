import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import ChannelManager, { Order } from '@refinio/one.models/lib/models/ChannelManager';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type { RawChannelEntry } from '@refinio/one.models/lib/models/ChannelManager.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { getInstanceOwnerEmail } from '@refinio/one.core/lib/instance.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Event data structure for journal updates.
 * This follows the standard event pattern used in one.core,
 * providing type information about what changed and how.
 */
export interface JournalEventData {
    type: 'add' | 'update' | 'delete';
    entry: JournalEntry;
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
    public readonly onJournalUpdated = new OEvent<(data: JournalEventData) => void>();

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

    /**
     * Cached entries for faster access, sorted by timestamp descending
     */
    private _entries: JournalEntry[] = [];

    constructor(
        private readonly channelManager: ChannelManager,
        private readonly leuteModel: LeuteModel
    ) {
        super();
        // Add state change listener
        this.state.onStateChange.listen((fromState, toState, event) => {
            console.log('[JournalModel] State transition:', {
                from: fromState,
                to: toState,
                event,
                timestamp: Date.now()
            });
        });
    }

    /**
     * Initialize the journal model.
     */
    public async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        try {
            console.log('[JournalModel] Starting initialization');
            console.log('[JournalModel] Current state:', this.state.currentState);
            
            // Get owner email from instance - this is our journal name
            const ownerEmail = getInstanceOwnerEmail();
            if (!ownerEmail) {
                throw new Error('Cannot initialize journal: No instance owner');
            }

            // Convert email to person ID hash
            const ownerId = await calculateIdHashOfObj({
                $type$: 'Person',
                email: ownerEmail
            }) as SHA256IdHash<Person>;

            // Create journal channel if it doesn't exist
            const channelExists = await this.channelManager.hasChannel(JournalModel.channelId, ownerId);
            if (!channelExists) {
                console.log('[JournalModel] Creating journal channel');
                await this.channelManager.createChannel(JournalModel.channelId, ownerId);
            }
            console.log('[JournalModel] Journal channel ready');

            // Load existing entries
            console.log('[JournalModel] Loading existing entries');
            const channelData = await this.channelManager.getObjectsWithType('JournalEntry', { 
                channelId: JournalModel.channelId,
                orderBy: Order.Descending 
            });
            
            // Process entries
            const entries = await Promise.all(
                channelData.map(async (d) => {
                    const obj = await getObject(d.dataHash);
                    if (obj.$type$ === 'JournalEntry') {
                        console.log('[JournalModel] Loaded entry:', {
                            name: obj.name,
                            type: obj.type
                        });
                        return obj as JournalEntry;
                    }
                    return null;
                })
            );

            // Store valid entries in cache
            this._entries = entries.filter(Boolean) as JournalEntry[];
            this._entries.sort((a, b) => b.timestamp - a.timestamp);
            console.log(`[JournalModel] Loaded ${this._entries.length} entries`);

            // Set up event listeners
            this.setupChannelListener();
            this.setupObjectEventListener();

            // Mark as initialized
            console.log('[JournalModel] Triggering init event...');
            this.state.triggerEvent('init');
            console.log('[JournalModel] Current state after init:', this.state.currentState);
            console.log('[JournalModel] Initialization complete');

        } catch (error) {
            console.error('[JournalModel] Initialization failed:', error);
            this.onError.emit(error instanceof Error ? error : new Error('Initialization failed'));
            throw error;
        }
    }

    /**
     * Add a new journal entry
     */
    public async addEntry(entry: JournalEntry): Promise<void> {
        this.state.assertCurrentState('Initialised');

        try {
            console.log('[JournalModel] Adding new entry:', {
                name: entry.name,
                type: entry.type
            });

            // Store in versioned storage first
            await storeVersionedObject(entry);

            // Then post to channel
            await this.channelManager.postToChannel(JournalModel.channelId, entry);

            // Update cache
            const index = this._entries.findIndex(e => e.name === entry.name);
            if (index === -1) {
                this._entries.push(entry);
            } else {
                this._entries[index] = entry;
            }
            this._entries.sort((a, b) => b.timestamp - a.timestamp);

            // Emit event
            this.onJournalUpdated.emit({
                type: 'add',
                entry
            });

            console.log('[JournalModel] Entry added successfully');
        } catch (error) {
            console.error('[JournalModel] Failed to add entry:', error);
            this.onError.emit(error instanceof Error ? error : new Error('Failed to add entry'));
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
                    console.log('[JournalModel] Processing channel update:', {
                        channelId,
                        entryCount: data.length
                    });

                    // Load objects for each entry
                    const entries = await Promise.all(
                        data.map(async (d: RawChannelEntry & {isNew: boolean}) => {
                            const obj = await getObject(d.dataHash);
                            if (obj.$type$ === 'JournalEntry') {
                                const entry = obj as JournalEntry;
                                console.log('[JournalModel] Processing journal entry:', {
                                    name: entry.name,
                                    type: entry.type,
                                    isNew: d.isNew
                                });

                                // Store in versioned storage to ensure persistence
                                await storeVersionedObject(entry);

                                // Update cache
                                const index = this._entries.findIndex(e => e.name === entry.name);
                                if (index === -1) {
                                    this._entries.push(entry);
                                    console.log('[JournalModel] Added new entry:', entry.name);
                                } else {
                                    this._entries[index] = entry;
                                    console.log('[JournalModel] Updated existing entry:', entry.name);
                                }
                                // Sort by timestamp descending
                                this._entries.sort((a, b) => b.timestamp - a.timestamp);
                                return {
                                    type: d.isNew ? 'add' : 'update',
                                    entry
                                } as JournalEventData;
                            }
                            console.log('[JournalModel] Skipping non-journal entry:', obj.$type$);
                            return null;
                        })
                    );

                    // Emit events for valid entries
                    const validEntries = entries.filter(Boolean);
                    console.log('[JournalModel] Emitting events for entries:', validEntries.length);
                    
                    validEntries.forEach(event => {
                        if (event) {
                            console.log('[JournalModel] Emitting event:', {
                                type: event.type,
                                name: event.entry.name,
                                entryType: event.entry.type
                            });
                            this.onJournalUpdated.emit(event);
                        }
                    });
                } catch (error) {
                    console.error('[JournalModel] Error processing channel update:', error);
                    this.onError.emit(error instanceof Error ? error : new Error('Error processing channel update'));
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
                        const entry = result.obj as JournalEntry;
                        console.log('[JournalModel] Processing object event for entry:', {
                            name: entry.name,
                            type: entry.type
                        });

                        // Update cache
                        const removedCount = this._entries.length;
                        this._entries = this._entries.filter(e => e.name !== entry.name);
                        const newCount = this._entries.length;
                        
                        console.log('[JournalModel] Cache updated:', {
                            removedEntries: removedCount - newCount,
                            remainingEntries: newCount
                        });

                        // Emit event
                        console.log('[JournalModel] Emitting delete event for:', entry.name);
                        this.onJournalUpdated.emit({
                            type: 'delete',
                            entry
                        });
                    }
                },
                'JournalModel: Object event listener',
                '*'
            )
        );
    }

    /**
     * Get all journal entries, sorted by timestamp in descending order
     */
    public async getEntries(): Promise<JournalEntry[]> {
        this.state.assertCurrentState('Initialised');
        console.log('[JournalModel] Returning entries:', {
            count: this._entries.length,
            types: this._entries.map(e => e.type)
        });
        return [...this._entries];
    }

    /**
     * Clean up event listeners and shutdown the model
     */
    public override async shutdown(): Promise<void> {
        this.disconnectFns.forEach(fn => fn());
        this.disconnectFns.length = 0;
    }
}