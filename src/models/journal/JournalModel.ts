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

            // Create journal channel if it doesn't exist - but don't wait for it to complete
            console.log('[JournalModel] Creating journal channel if needed (non-blocking)');
            this.channelManager.createChannel('journal')
                .then(() => {
                    console.log('[JournalModel] Journal channel created or already exists');
                })
                .catch(channelError => {
                    console.error('[JournalModel] Error creating journal channel:', channelError);
                    // Continue without failing - this is expected on a fresh device
                });

            // Check for existing journal channels
            console.log('[JournalModel] Checking for existing journal channels');
            const channels = await Promise.race([
                this.channelManager.channels({ channelId: 'journal' }),
                // Add a timeout to ensure this doesn't hang either
                new Promise<any[]>(resolve => {
                    setTimeout(() => {
                        console.warn('[JournalModel] Channels query timed out, assuming no channels');
                        resolve([]);
                    }, 5000);
                })
            ]);
            
            console.log('[JournalModel] Found', channels.length, 'journal channels');
            
            if (channels && channels.length > 0) {
                // Initial load of existing entries
                console.log('[JournalModel] Loading existing entries with timeout protection');
                try {
                    // Use Promise.race to prevent hanging during entry loading
                    const entriesPromise = this.loadExistingEntries();
                    const timeoutPromise = new Promise<any[]>(resolve => {
                        setTimeout(() => {
                            console.warn('[JournalModel] Entries loading timed out, continuing with empty set');
                            resolve([]);
                        }, 5000);
                    });
                    
                    const entries = await Promise.race([entriesPromise, timeoutPromise]);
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
                console.log('[JournalModel] No existing journal channels found on this device');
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
            
            if (this.sources.length === 0) {
                console.log('[JournalModel] No sources configured, returning empty result');
                return;
            }
            
            // Retrieve entries from all sources
            for (const source of this.sources) {
                console.log('[JournalModel] Processing source with eventType:', source.eventType);
                
                try {
                    console.log('[JournalModel] Calling retrieveFn for source:', source.eventType);
                    
                    if (!source.retrieveFn) {
                        console.warn(`[JournalModel] Source ${source.eventType} has no retrieveFn, skipping`);
                        continue;
                    }
                    
                    const iterator = source.retrieveFn(queryOptions);
                    
                    if (!iterator) {
                        console.warn(`[JournalModel] Source ${source.eventType} returned no iterator, skipping`);
                        continue;
                    }
                    
                    console.log('[JournalModel] Got iterator for source:', source.eventType);
                    
                    let entryCount = 0;
                    let shouldContinue = true;
                    
                    try {
                        while (shouldContinue) {
                            // Get the next value with next()
                            let result;
                            try {
                                result = await iterator.next();
                            } catch (nextError) {
                                console.error(`[JournalModel] Error getting next value for source ${source.eventType}:`, nextError);
                                break; // Exit the loop on error
                            }
                            
                            // Check if we're done
                            if (result.done) {
                                console.log(`[JournalModel] Iterator for source ${source.eventType} completed`);
                                break;
                            }
                            
                            // Process the value
                            const data = result.value;
                            if (!data) {
                                console.warn(`[JournalModel] Received null/undefined data from source ${source.eventType}, skipping`);
                                continue;
                            }
                            
                            console.log('[JournalModel] Processing entry from source:', source.eventType);
                            
                            try {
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
                                
                                entryCount++;
                                console.log(`[JournalModel] Yielding entry ${entryCount} from source:`, source.eventType);
                                yield entry;
                            } catch (processError) {
                                console.error(`[JournalModel] Error processing entry from source ${source.eventType}:`, processError);
                                // Continue to next entry instead of breaking the loop
                            }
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
            let iteratorCompleted = false;
            
            // Add a maximum time or maximum entries to prevent hanging
            const startTime = Date.now();
            const MAX_ITERATION_TIME = 3000; // 3 seconds max
            const MAX_ENTRIES = 100; // Don't load more than 100 entries at once
            
            try {
                while (!iteratorCompleted) {
                    // Check if we've exceeded time or entry limits
                    if (Date.now() - startTime > MAX_ITERATION_TIME) {
                        console.warn(`[JournalModel] Iteration exceeded time limit (${MAX_ITERATION_TIME}ms), stopping`);
                        break;
                    }
                    
                    if (count >= MAX_ENTRIES) {
                        console.warn(`[JournalModel] Reached maximum entry count (${MAX_ENTRIES}), stopping`);
                        break;
                    }
                    
                    // Get next entry with timeout protection
                    try {
                        const nextPromise = iterator.next();
                        const timeoutPromise = new Promise<never>((_, reject) => {
                            setTimeout(() => reject(new Error('Iterator next() timed out')), 1000);
                        });
                        
                        const result = await Promise.race([nextPromise, timeoutPromise]) as IteratorResult<JournalEntry, any>;
                        
                        if (result.done) {
                            console.log('[JournalModel] Iterator completed normally');
                            iteratorCompleted = true;
                            break;
                        }
                        
                        if (result.value) {
                            count++;
                            console.log(`[JournalModel] Added entry ${count} to results`);
                            entries.push(result.value);
                        }
                    } catch (nextError) {
                        console.error('[JournalModel] Error getting next entry:', nextError);
                        break; // Exit on error
                    }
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