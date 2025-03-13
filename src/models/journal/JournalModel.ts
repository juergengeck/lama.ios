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
    private _isInitialized = false;
    private _initCallCount = 0;

    constructor(sources: JournalSource[], channelManager: ChannelManager) {
        console.log('[JournalModel:constructor] Creating JournalModel with', sources.length, 'sources');
        this.sources = sources;
        this.channelManager = channelManager;
        
        // Add debug wrappers directly to our event objects
        const originalOnStateChangeEmit = this.onStateChange.emit;
        this.onStateChange.emit = (state) => {
            console.log(`[JournalModel:event] Emitting onStateChange event: ${state}`);
            const result = originalOnStateChangeEmit.call(this.onStateChange, state);
            return result;
        };
        
        // Simplify listener wrapper to reduce log noise
        const originalOnStateChangeListen = this.onStateChange.listen;
        this.onStateChange.listen = (listener) => {
            console.log(`[JournalModel:event] Adding listener to onStateChange event`);
            return originalOnStateChangeListen.call(this.onStateChange, listener);
        };
    }

    public async init(): Promise<void> {
        this._initCallCount++;
        console.log(`[JournalModel] Starting initialization (call #${this._initCallCount}), current state: ${this.state}, isInitialized: ${this._isInitialized}`);
        
        try {
            // Skip initialization if already initialized
            if (this._isInitialized) {
                console.log('[JournalModel] Already initialized, skipping full init process');
                
                // Make sure we're in the ready state
                if (this.state !== 'ready') {
                    console.log('[JournalModel] Ensuring we are in ready state');
                    this.setState('ready');
                } else {
                    console.log('[JournalModel] Already in ready state, no change needed');
                }
                return;
            }
            
            this.setState('initializing');

            // Subscribe to all sources
            console.log(`[JournalModel] Setting up listeners for ${this.sources.length} sources`);
            for (const source of this.sources) {
                console.log('[JournalModel] Setting up listener for source:', source.eventType);
                try {
                    source.event.listen(async () => {
                        console.log(`[JournalModel] Source event triggered for: ${source.eventType}`);
                        await this.handleSourceUpdate(source);
                    });
                    console.log(`[JournalModel] Successfully set up listener for source: ${source.eventType}`);
                } catch (error) {
                    console.error('[JournalModel] Error setting up listener for source:', error);
                    // Continue despite the error
                }
            }

            // On a fresh device, we won't have a journal channel
            // Create it but don't wait for it to complete - this operation is non-blocking
            console.log('[JournalModel] Creating journal channel if needed (non-blocking)');
            this.createJournalChannel();

            // Don't wait for channel creation/loading to complete
            // Mark as initialized and set to ready after setting up listeners
            console.log('[JournalModel] Setting _isInitialized to true immediately after setup');
            this._isInitialized = true;
            
            // State will be set to ready by createJournalChannel(), but set it here as well
            // in case that method hasn't transitioned the state yet
            console.log('[JournalModel] Transitioning to ready state');
            this.setState('ready');
            console.log('[JournalModel] Initialization complete, state set to ready');
        } catch (error) {
            console.error('[JournalModel] Initialization error:', error);
            if (error instanceof Error && error.stack) {
                console.error('[JournalModel] Error stack:', error.stack);
            }
            
            // Still mark as initialized and transition to ready on error
            // This ensures the UI doesn't hang even if there's an error
            console.log('[JournalModel] Setting _isInitialized to true despite error');
            this._isInitialized = true;
            
            console.log('[JournalModel] Forcing state to ready after error');
            this.setState('ready');
            console.log('[JournalModel] Forced ready state after error to prevent UI hanging');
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
                console.log(`[JournalModel] Preparing to emit state change event: ${newState}`);
                this.onStateChange.emit(newState);
                console.log(`[JournalModel] State change event emitted successfully for: ${newState}`);
                
                // Add a verification check - did our event actually get processed?
                setTimeout(() => {
                    console.log(`[JournalModel] Verification: Current state is ${this.state}, was set to ${newState}`);
                }, 500);
                
            } catch (error) {
                console.error(`[JournalModel] Error emitting state change:`, error);
                if (error instanceof Error && error.stack) {
                    console.error('[JournalModel] Error stack:', error.stack);
                }
            }
        } else {
            console.log(`[JournalModel] State already at ${newState}, not changing`);
        }
    }

    private handleError(error: Error): void {
        this.setState('error');
        this.onError.emit(error);
    }

    /**
     * Create the journal channel without waiting for it to complete
     * This is a non-blocking operation
     */
    private createJournalChannel(): void {
        console.log('[JournalModel] Starting createJournalChannel()');
        
        // This operation should fail fast in a controlled environment
        try {
            if (!this.channelManager) {
                console.error('[JournalModel] Channel manager not available');
                throw new Error('Channel manager not available for journal channel creation');
            }
            
            // Log all available methods for diagnostics
            console.log('[JournalModel] Available methods on channelManager:', 
                Object.getOwnPropertyNames(Object.getPrototypeOf(this.channelManager))
                    .filter(name => typeof (this.channelManager as any)[name] === 'function')
            );
            
            // Check if createChannel method exists
            let channelCreationPromise: Promise<string>;
            
            if (typeof (this.channelManager as any).createChannel !== 'function') {
                console.error('[JournalModel] createChannel method not found on channelManager');
                console.log('[JournalModel] Trying alternative channel creation methods...');
                
                // Try alternative methods if they exist
                if (typeof (this.channelManager as any).addChannel === 'function') {
                    console.log('[JournalModel] Using addChannel method');
                    channelCreationPromise = (this.channelManager as any).addChannel('journal');
                } else if (typeof (this.channelManager as any).newChannel === 'function') {
                    console.log('[JournalModel] Using newChannel method');
                    channelCreationPromise = (this.channelManager as any).newChannel('journal');
                } else {
                    throw new Error('No method found to create a channel - ChannelManager API mismatch');
                }
            } else {
                // Standard method exists
                console.log('[JournalModel] Using createChannel method');
                channelCreationPromise = this.channelManager.createChannel('journal');
            }
            
            // Directly create the channel without timeout handling
            channelCreationPromise
                .then((channelId) => {
                    console.log(`[JournalModel] Journal channel created successfully with ID: ${channelId}`);
                    
                    // Once the channel is created, try loading any existing entries
                    console.log('[JournalModel] Starting to load existing entries after channel creation');
                    return this.loadExistingEntries();
                })
                .then(entries => {
                    console.log('[JournalModel] Loaded', entries.length, 'existing entries after channel creation');
                    if (entries.length > 0) {
                        console.log('[JournalModel] Emitting updates for loaded entries');
                        entries.forEach(entry => {
                            this.onUpdated.emit({
                                type: 'add',
                                entry,
                                source: 'initial'
                            });
                        });
                        console.log('[JournalModel] Finished emitting updates for all entries');
                    } else {
                        console.log('[JournalModel] No entries to emit updates for');
                    }
                    
                    // Ensure we're in ready state after loading entries
                    this._isInitialized = true;
                    this.setState('ready');
                })
                .catch(error => {
                    console.error('[JournalModel] Error in journal channel creation or loading entries:', error);
                    // Propagate the error - in a controlled environment we should fail fast
                    this.handleError(error instanceof Error ? error : new Error(String(error)));
                    // Still set ready state to keep UI responsive, but report the error
                    this._isInitialized = true;
                    this.setState('ready');
                });
        } catch (error) {
            console.error('[JournalModel] Unexpected error in createJournalChannel:', error);
            // Propagate the error rather than silently continuing
            this.handleError(error instanceof Error ? error : new Error(String(error)));
            // Still ensure we're in ready state to keep UI responsive
            this._isInitialized = true;
            this.setState('ready');
        }
    }
}