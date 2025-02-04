import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import type { JournalEntry } from '../../recipes/JournalRecipes';

export interface JournalSource {
    event: OEvent<() => void>;
    retrieveFn: (queryOptions?: QueryOptions) => AsyncGenerator<any>;
    eventType: string;
}

export interface JournalEventData {
    type: 'add' | 'update' | 'delete';
    entry: JournalEntry;
    source?: string;
}

export class JournalModel {
    public readonly onUpdated = new OEvent<(data: JournalEventData) => void>();
    public readonly onError = new OEvent<(error: Error) => void>();
    public readonly onStateChange = new OEvent<(state: 'initializing' | 'ready' | 'error') => void>();
    
    private readonly sources: JournalSource[];
    private readonly channelManager: ChannelManager;
    private state: 'initializing' | 'ready' | 'error' = 'initializing';

    constructor(sources: JournalSource[], channelManager: ChannelManager) {
        this.sources = sources;
        this.channelManager = channelManager;
    }

    public async init(): Promise<void> {
        try {
            this.setState('initializing');

            // Subscribe to all sources
            for (const source of this.sources) {
                source.event.listen(async () => {
                    await this.handleSourceUpdate(source);
                });
            }

            // Create journal channel if it doesn't exist
            await this.channelManager.createChannel('journal');

            // Subscribe to journal channel for remote updates
            await this.channelManager.channels({ channelId: 'journal' }).then(async (channels) => {
                if (channels.length > 0) {
                    // Initial load of existing entries
                    const entries = await this.loadExistingEntries();
                    entries.forEach(entry => {
                        this.onUpdated.emit({
                            type: 'add',
                            entry,
                            source: 'initial'
                        });
                    });
                }
            });

            this.setState('ready');
        } catch (error) {
            const err = error instanceof Error ? error : new Error('Failed to initialize journal');
            this.handleError(err);
            throw err;
        }
    }

    public async shutdown(): Promise<void> {
        // Unsubscribe from all sources
        for (const source of this.sources) {
            source.event.listen(() => {});  // Clear listeners
        }
    }

    private async handleSourceUpdate(source: JournalSource): Promise<void> {
        try {
            // Retrieve all entries from the source
            const iterator = source.retrieveFn();
            for await (const data of iterator) {
                const idObj = {
                    $type$: 'JournalEntry' as const,
                    timestamp: data.timestamp || Date.now(),
                    type: source.eventType,
                    data: data as object
                };
                const id = await calculateIdHashOfObj(idObj);

                const entry: JournalEntry = {
                    ...idObj,
                    id
                };

                // Post to channel
                await this.channelManager.postToChannel('journal', entry);

                // Emit update event
                this.onUpdated.emit({
                    type: 'add',
                    entry,
                    source: source.eventType
                });
            }
        } catch (error) {
            this.handleError(error instanceof Error ? error : new Error('Failed to handle source update'));
        }
    }

    public async *entriesIterator(queryOptions?: QueryOptions): AsyncGenerator<JournalEntry> {
        try {
            // Retrieve entries from all sources
            for (const source of this.sources) {
                const iterator = source.retrieveFn(queryOptions);
                for await (const data of iterator) {
                    const idObj = {
                        $type$: 'JournalEntry' as const,
                        timestamp: data.timestamp || Date.now(),
                        type: source.eventType,
                        data: data as object
                    };
                    const id = await calculateIdHashOfObj(idObj);

                    const entry: JournalEntry = {
                        ...idObj,
                        id
                    };
                    yield entry;
                }
            }
        } catch (error) {
            this.handleError(error instanceof Error ? error : new Error('Failed to iterate entries'));
            throw error;
        }
    }

    private async loadExistingEntries(): Promise<JournalEntry[]> {
        const entries: JournalEntry[] = [];
        const iterator = this.entriesIterator();
        for await (const entry of iterator) {
            entries.push(entry);
        }
        return entries.sort((a, b) => b.timestamp - a.timestamp);
    }

    private setState(newState: 'initializing' | 'ready' | 'error'): void {
        if (this.state !== newState) {
            this.state = newState;
            this.onStateChange.emit(newState);
        }
    }

    private handleError(error: Error): void {
        this.setState('error');
        this.onError.emit(error);
    }
}