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
    private _initTimeout: ReturnType<typeof setTimeout> | null = null;
    private _isInitialized = false;

    constructor(sources: JournalSource[], channelManager: ChannelManager) {
        this.sources = sources;
        this.channelManager = channelManager;
    }

    public async init(): Promise<void> {
        console.log('[JournalModel] Starting initialization');
        
        // Only set a timeout as a last resort safety measure
        this._initTimeout = setTimeout(() => {
            console.warn('[JournalModel] Initialization timed out after 10 seconds');
            
            if (this.state === 'initializing') {
                this.setState('ready');
                console.log('[JournalModel] Forced state to ready after timeout');
            }
        }, 10000); // 10 second timeout
        
        try {
            // Skip initialization if already initialized
            if (this._isInitialized) {
                console.log('[JournalModel] Already initialized, skipping init');
                
                // Clean up the timeout since we're done
                if (this._initTimeout) {
                    clearTimeout(this._initTimeout);
                    this._initTimeout = null;
                }
                
                // Make sure we're in the ready state
                this.setState('ready');
                return;
            }
            
            this.setState('initializing');

            // Subscribe to all sources
            for (const source of this.sources) {
                console.log('[JournalModel] Setting up listener for source:', source.eventType);
                source.event.listen(async () => {
                    await this.handleSourceUpdate(source);
                });
            }

            // Create journal channel if it doesn't exist
            console.log('[JournalModel] Creating journal channel if needed');
            try {
                await this.channelManager.createChannel('journal');
                console.log('[JournalModel] Journal channel created or already exists');
            } catch (channelError) {
                console.error('[JournalModel] Error creating journal channel:', channelError);
                // Continue without failing the whole init - this might be a transient error
            }

            // Subscribe to journal channel for remote updates
            console.log('[JournalModel] Checking for existing journal channels');
            try {
                const channels = await this.channelManager.channels({ channelId: 'journal' });
                console.log('[JournalModel] Found', channels.length, 'journal channels');
                
                if (channels.length > 0) {
                    // Initial load of existing entries
                    console.log('[JournalModel] Loading existing entries');
                    try {
                        const entries = await this.loadExistingEntries();
                        console.log('[JournalModel] Loaded', entries.length, 'existing entries');
                        
                        entries.forEach(entry => {
                            this.onUpdated.emit({
                                type: 'add',
                                entry,
                                source: 'initial'
                            });
                        });
                    } catch (loadError) {
                        console.error('[JournalModel] Error loading existing entries:', loadError);
                        // Continue without failing - we'll still transition to ready state
                    }
                } else {
                    console.log('[JournalModel] No existing journal channels found');
                }
            } catch (channelsError) {
                console.error('[JournalModel] Error checking for journal channels:', channelsError);
                // Continue without failing - we'll still transition to ready state
            }

            // Clean up the timeout since we're done
            if (this._initTimeout) {
                clearTimeout(this._initTimeout);
                this._initTimeout = null;
            }
            
            // Mark as initialized
            this._isInitialized = true;
            
            // Transition to ready state, even if we had non-fatal errors during initialization
            this.setState('ready');
            console.log('[JournalModel] Initialization complete, state set to ready');
        } catch (error) {
            // Clean up the timeout in case of error
            if (this._initTimeout) {
                clearTimeout(this._initTimeout);
                this._initTimeout = null;
            }
            
            const err = error instanceof Error ? error : new Error('Failed to initialize journal');
            console.error('[JournalModel] Critical initialization error:', err);
            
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
            console.log('[JournalModel] entriesIterator started with query options:', queryOptions);
            
            // Retrieve entries from all sources
            for (const source of this.sources) {
                console.log('[JournalModel] Processing source with eventType:', source.eventType);
                
                try {
                    console.log('[JournalModel] Calling retrieveFn for source:', source.eventType);
                    const iterator = source.retrieveFn(queryOptions);
                    console.log('[JournalModel] Got iterator for source:', source.eventType);
                    
                    let entryCount = 0;
                    try {
                        for await (const data of iterator) {
                            console.log('[JournalModel] Processing entry from source:', source.eventType);
                            const idObj = {
                                $type$: 'JournalEntry' as const,
                                timestamp: data.timestamp || Date.now(),
                                type: source.eventType,
                                data: data as object
                            };
                            console.log('[JournalModel] Created ID object for entry');
                            
                            const id = await calculateIdHashOfObj(idObj);
                            console.log('[JournalModel] Calculated ID hash for entry:', id);
                            
                            const entry: JournalEntry = {
                                ...idObj,
                                id
                            };
                            
                            entryCount++;
                            console.log(`[JournalModel] Yielding entry ${entryCount} from source:`, source.eventType);
                            yield entry;
                        }
                    } catch (iterationError) {
                        console.error(`[JournalModel] Error during iteration for source ${source.eventType}:`, iterationError);
                        // Continue with what we have so far - don't fail the entire process
                    }
                    
                    console.log(`[JournalModel] Finished processing source: ${source.eventType}, yielded ${entryCount} entries`);
                } catch (sourceError) {
                    console.error(`[JournalModel] Error processing source ${source.eventType}:`, sourceError);
                    // Continue with next source instead of failing everything
                }
            }
            console.log('[JournalModel] entriesIterator completed successfully');
        } catch (error) {
            console.error('[JournalModel] entriesIterator failed with error:', error);
            if (error instanceof Error && error.stack) {
                console.error('[JournalModel] Error stack:', error.stack);
            }
            this.handleError(error instanceof Error ? error : new Error('Failed to iterate entries'));
            // Don't rethrow - allow iterator to complete gracefully
        }
    }

    private async loadExistingEntries(): Promise<JournalEntry[]> {
        console.log('[JournalModel] loadExistingEntries started');
        const entries: JournalEntry[] = [];
        
        try {
            console.log('[JournalModel] Creating entriesIterator');
            const iterator = this.entriesIterator();
            console.log('[JournalModel] Got iterator, starting to consume entries');
            
            let count = 0;
            try {
                for await (const entry of iterator) {
                    count++;
                    console.log(`[JournalModel] Added entry ${count} to results`);
                    entries.push(entry);
                }
            } catch (iterationError) {
                console.error('[JournalModel] Error during entries iteration:', iterationError);
                // Continue with what we have so far
            }
            
            console.log(`[JournalModel] All ${entries.length} entries loaded, sorting by timestamp`);
            return entries.sort((a, b) => b.timestamp - a.timestamp);
        } catch (error) {
            console.error('[JournalModel] loadExistingEntries failed with error:', error);
            if (error instanceof Error && error.stack) {
                console.error('[JournalModel] Error stack:', error.stack);
            }
            
            // Return what we have so far rather than failing completely
            console.warn(`[JournalModel] Returning ${entries.length} entries despite error`);
            return entries.sort((a, b) => b.timestamp - a.timestamp);
        }
    }

    private setState(newState: 'initializing' | 'ready' | 'error'): void {
        console.log(`[JournalModel] setState called with state: ${newState}, current state: ${this.state}`);
        
        if (this.state !== newState) {
            console.log(`[JournalModel] State changing from ${this.state} to ${newState}`);
            this.state = newState;
            
            try {
                console.log(`[JournalModel] Emitting state change event: ${newState}`);
                this.onStateChange.emit(newState);
                console.log(`[JournalModel] State change event emitted successfully`);
            } catch (error) {
                console.error(`[JournalModel] Error emitting state change:`, error);
            }
        } else {
            console.log(`[JournalModel] State already at ${newState}, not changing`);
        }
    }

    private handleError(error: Error): void {
        this.setState('error');
        this.onError.emit(error);
    }
}