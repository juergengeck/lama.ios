import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import ChannelManager, { Order } from '@refinio/one.models/lib/models/ChannelManager';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type { RawChannelEntry } from '@refinio/one.models/src/models/ChannelManager.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { getInstanceOwnerEmail } from '@refinio/one.core/lib/instance.js';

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

    /**
     * Cached entries for faster access, sorted by timestamp descending
     */
    private _entries: JournalEntry[] = [];

    constructor(
        private readonly channelManager: ChannelManager,
        private readonly leuteModel: LeuteModel
    ) {
        super();
    }

    /**
     * Initialize the journal model.
     * Uses the instance owner's email as the journal name since there's only one journal per user.
     */
    public async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        try {
            console.log('[JournalModel] Starting initialization');
            
            // Get owner email from instance - this is our journal name
            const ownerEmail = getInstanceOwnerEmail();
            if (!ownerEmail) {
                throw new Error('Cannot initialize journal: No instance owner');
            }

            // Create journal channel
            await this.channelManager.createChannel(JournalModel.channelId);
            console.log('[JournalModel] Journal channel registered');

            // Set up event listeners
            this.setupChannelListener();
            this.setupObjectEventListener();

            // Mark as initialized - we start with no entries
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
                                const entry = obj as JournalEntry;
                                // Update cache
                                const index = this._entries.findIndex(e => e.name === entry.name);
                                if (index === -1) {
                                    this._entries.push(entry);
                                } else {
                                    this._entries[index] = entry;
                                }
                                // Sort by timestamp descending
                                this._entries.sort((a, b) => b.timestamp - a.timestamp);
                                return {
                                    type: d.isNew ? 'add' : 'update',
                                    entry
                                } as JournalEventData;
                            }
                            return null;
                        })
                    );

                    // Emit events for valid entries
                    entries.filter(Boolean).forEach(event => {
                        if (event) this.onUpdated.emit(event);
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
                        // Update cache
                        this._entries = this._entries.filter(e => e.name !== entry.name);
                        // Emit event
                        this.onUpdated.emit({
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