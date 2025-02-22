import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { JournalEntry } from '../recipes/JournalRecipes';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { Channel } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChannelInfo } from '@refinio/one.models/lib/recipes/ChannelRecipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { LLMCapability } from '../recipes/llm';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { convertToLLMAssistantTopic } from '../recipes/llm';
import type { LLM } from '../recipes/llm';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Register LLMChannelData as a valid type
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        LLMChannelData: LLMChannelData;
        Message: Message;
    }
}

/**
 * Message type for chat messages
 */
export interface Message {
    $type$: 'Message';
    text: string;
    timestamp: number;
    from: SHA256IdHash<Person>;
}

/**
 * LLM channel data type for storing LLM-specific information
 */
export interface LLMChannelData {
    $type$: 'LLMChannelData';
    llmName: string;
    modelType: 'local' | 'cloud' | 'anthropic' | 'openai';
    capabilities: LLMCapability[];
    personId: SHA256IdHash<Person>;
    temperature: number;
    maxTokens: number;
    lastInitialized: number;
}

/**
 * Extended TopicModel that adds journal entries for topic creation
 * and handles LLM-specific functionality through the channel system
 */
export class TopicModelExtended extends TopicModel {
    private readonly _channelManager: ChannelManager;
    private readonly _leuteModel: LeuteModel;

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super(channelManager, leuteModel);
        this._channelManager = channelManager;
        this._leuteModel = leuteModel;
    }

    /**
     * Wait for channel manager to be fully ready and operational
     * Uses the new channel system features for better reliability
     */
    private async waitForChannelManager(): Promise<void> {
        const startTime = Date.now();
        console.log('[TopicModelExtended] CHANNEL_MANAGER_WAIT_START:', {
            timestamp: startTime,
            state: 'starting'
        });

        try {
            // First try to get channels directly
            const channels = await this._channelManager.channels({});
            if (channels !== undefined) {
                console.log('[TopicModelExtended] CHANNEL_MANAGER_READY:', {
                    duration: Date.now() - startTime,
                    state: 'ready_immediately'
                });
                return;
            }
        } catch (error) {
            console.log('[TopicModelExtended] CHANNEL_MANAGER_INITIAL_CHECK:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: Date.now() - startTime,
                state: 'not_ready'
            });
        }
        
        // If not ready, wait for the onUpdated event
        return new Promise((resolve, reject) => {
            let isResolved = false;
            const timeout = setTimeout(() => {
                if (!isResolved) {
                    console.error('[TopicModelExtended] CHANNEL_MANAGER_TIMEOUT:', {
                        duration: Date.now() - startTime,
                        state: 'timeout'
                    });
                    reject(new Error('Channel manager initialization timeout'));
                }
            }, 30000); // 30 second timeout

            const unsubscribe = this._channelManager.onUpdated.listen(() => {
                // Check if we can query channels
                this._channelManager.channels({}).then(channels => {
                    if (channels !== undefined && !isResolved) {
                        isResolved = true;
                        clearTimeout(timeout);
                        unsubscribe();
                        console.log('[TopicModelExtended] CHANNEL_MANAGER_READY:', {
                            duration: Date.now() - startTime,
                            state: 'ready_after_wait'
                        });
                        resolve();
                    }
                }).catch(err => {
                    if (!isResolved) {
                        isResolved = true;
                        clearTimeout(timeout);
                        unsubscribe();
                        console.error('[TopicModelExtended] CHANNEL_MANAGER_ERROR:', {
                            error: err instanceof Error ? err.message : 'Unknown error',
                            duration: Date.now() - startTime,
                            state: 'error'
                        });
                        reject(err);
                    }
                });
            });
        });
    }

    /**
     * Wait for channel to be ready and accessible
     * @param channelId The ID of the channel to check
     * @param channelOwner Optional owner of the channel
     * 
     * TODO: This should be moved to one.models TopicModel class
     * This is a temporary workaround until the channel verification
     * logic is properly implemented in the base class.
     */
    async waitForChannelReady(channelId: string, channelOwner?: SHA256IdHash<Person>): Promise<void> {
        if (!channelId) {
            return;
        }

        // Use the provided owner or get the system owner
        const effectiveOwner = channelOwner || await calculateIdHashOfObj({ 
            $type$: 'Person', 
            email: 'system@lama.local' 
        }) as SHA256IdHash<Person>;

        // Maximum number of retries
        const maxRetries = 10;
        const retryDelay = 100; // ms
        let retryCount = 0;

        while (retryCount < maxRetries) {
            // List all channels for this owner
            console.log('[TopicModelExtended] LISTING_ALL_CHANNELS:', {
                owner: effectiveOwner,
                state: 'listing_channels',
                attempt: retryCount + 1
            });
            
            const allChannels = await this._channelManager.channels({ owner: effectiveOwner });
            console.log('[TopicModelExtended] ALL_CHANNELS:', {
                owner: effectiveOwner,
                channelCount: allChannels.length,
                channels: allChannels.map(c => ({
                    id: c.id,
                    owner: c.owner || 'no_owner'
                })),
                state: 'channels_listed',
                attempt: retryCount + 1
            });

            // Check if our channel exists in the list
            const channelExists = allChannels.some(c => c.id === channelId);
            if (channelExists) {
                console.log('[TopicModelExtended] Channel found and ready:', {
                    channelId,
                    attempt: retryCount + 1
                });
                return;
            }

            console.log('[TopicModelExtended] Channel not found, retrying:', {
                channelId,
                attempt: retryCount + 1,
                remaining: maxRetries - retryCount - 1
            });

            // Wait before next attempt
            await new Promise(resolve => setTimeout(resolve, retryDelay));
            retryCount++;
        }

        // If we get here, channel never appeared
        console.error('[TopicModelExtended] Channel never became ready:', {
            channelId,
            attempts: maxRetries
        });
        throw new Error(`Channel ${channelId} did not become ready after ${maxRetries} attempts`);
    }

    /**
     * Override createOneToOneTopic to fix channel ID generation
     * Creates one to one topic (person to person) with correct channel ID
     * @param from First participant
     * @param to Second participant
     * @param channelOwner Optional owner for the channel
     */
    public async createOneToOneTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<Topic> {
        // Wait for channel manager to be ready - this is still needed for initialization
        await this.waitForChannelManager();

        // Let parent create topic and channel
        const topic = await super.createOneToOneTopic(from, to, channelOwner);

        try {
            // Create journal entry for topic creation
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                timestamp: Date.now(),
                name: `topic-created-${topic.id}`,
                type: 'topic-created',
                data: {
                    topicId: topic.id,
                    from,
                    to,
                    channelOwner,
                    type: 'one-to-one'
                }
            };

            // Post to journal channel
            console.log('[TopicModelExtended] POSTING_JOURNAL_ENTRY:', {
                entry: journalEntry,
                state: 'posting_journal'
            });
            await this._channelManager.postToChannel('journal', journalEntry);
            console.log('[TopicModelExtended] JOURNAL_ENTRY_POSTED:', {
                entry: journalEntry,
                state: 'journal_posted'
            });
        } catch (error) {
            // Log error but don't fail the topic creation
            console.error('[TopicModelExtended] Failed to create journal entry:', error);
        }
        
        return topic;
    }

    /**
     * Create a group topic and log it in the journal
     */
    public async createGroupTopic(
        topicName: string,
        topicId?: string,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<Topic> {
        // Wait for channel manager to be ready
        await this.waitForChannelManager();

        console.log('[TopicModelExtended] Creating group topic:', {
            topicName,
            topicId,
            channelOwner
        });

        // Create the topic using the parent method
        const topic = await super.createGroupTopic(topicName, topicId, channelOwner);
        console.log('[TopicModelExtended] Group topic created:', topic.id);

        try {
            // Create journal entry after topic is successfully created
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                timestamp: Date.now(),
                name: `topic-created-${topic.id}`,
                type: 'topic-created',
                data: {
                    topicId: topic.id,
                    name: topicName,
                    channelOwner,
                    type: 'group'
                }
            };

            // Post to journal channel
            console.log('[TopicModelExtended] Creating journal entry for group topic:', topic.id);
            await this._channelManager.postToChannel('journal', journalEntry);
            console.log('[TopicModelExtended] Journal entry created for group topic:', topic.id);
        } catch (error) {
            // Log error but don't fail the topic creation
            console.error('[TopicModelExtended] Failed to create journal entry:', error);
        }

        return topic;
    }

    /**
     * Creates a topic for LLM chat and initializes it with the given data
     * @param from The person creating the topic and channel owner
     * @param to The target LLM for the topic
     * @param llmData The LLM metadata for initialization
     * @returns The created topic
     */
    public async createLLMTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>,
        llmData: LLM
    ): Promise<Topic> {
        const startTime = Date.now();
        const debugInfo = {
            from,
            to,
            owner: from,
            startTime,
            channelManager: {
                type: this._channelManager.constructor.name,
                hasOnUpdated: !!this._channelManager.onUpdated,
                channels: await this._channelManager.channels({})
            }
        };
        
        console.log('[TopicModelExtended] CREATE_LLM_TOPIC_START:', {
            ...debugInfo,
            state: 'starting'
        });

        // Wait for channel manager to be ready
        await this.waitForChannelManager();
        console.log('[TopicModelExtended] CHANNEL_MANAGER_READY:', {
            ...debugInfo,
            duration: Date.now() - startTime,
            state: 'channel_manager_ready'
        });

        // Create the topic first - app owner owns the channel
        console.log('[TopicModelExtended] CREATING_BASE_TOPIC:', {
            ...debugInfo,
            state: 'creating_topic'
        });

        // Let parent handle topic and channel creation
        const topic = await super.createOneToOneTopic(from, to, from);
        
        console.log('[TopicModelExtended] BASE_TOPIC_CREATED:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            timestamp: Date.now() - startTime,
            state: 'topic_created'
        });

        // Initialize channel with required data structures
        const initMessage: Message = {
            $type$: 'Message',
            text: 'Channel initialized',
            timestamp: Date.now(),
            from
        };

        // Post initialization message to ensure channel is properly created
        console.log('[TopicModelExtended] POSTING_INIT_MESSAGE:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            timestamp: Date.now() - startTime,
            state: 'posting_init',
            message: initMessage,
            messageType: initMessage.$type$,
            messageFrom: initMessage.from
        });

        await this._channelManager.postToChannel(topic.channel, initMessage, from);

        // Wait for channel to be ready after initialization
        console.log('[TopicModelExtended] WAITING_FOR_CHANNEL:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            timestamp: Date.now() - startTime,
            state: 'waiting_for_channel'
        });

        await this.waitForChannelReady(topic.channel, from);

        console.log('[TopicModelExtended] CHANNEL_READY:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            timestamp: Date.now() - startTime,
            state: 'channel_ready'
        });

        // Convert to LLM topic type
        const llmTopic = await convertToLLMAssistantTopic(topic, llmData);
        
        console.log('[TopicModelExtended] TOPIC_CONVERTED:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            type: llmTopic.$type$,
            timestamp: Date.now() - startTime,
            state: 'topic_converted',
            llmTopic: {
                $type$: llmTopic.$type$,
                type: llmTopic.type,
                id: llmTopic.id,
                name: llmTopic.name,
                channel: llmTopic.channel,
                capabilities: llmTopic.capabilities,
                summaryConfigEnabled: llmTopic.summaryConfigEnabled,
                summaryConfigMaxLength: llmTopic.summaryConfigMaxLength,
                metadata: llmTopic.metadata
            }
        });

        // Post LLM data to channel
        console.log('[TopicModelExtended] POSTING_LLM_DATA:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            timestamp: Date.now() - startTime,
            state: 'posting_llm_data',
            data: {
                $type$: llmTopic.$type$,
                type: llmTopic.type,
                id: llmTopic.id,
                name: llmTopic.name,
                channel: llmTopic.channel,
                capabilities: llmTopic.capabilities,
                summaryConfigEnabled: llmTopic.summaryConfigEnabled,
                summaryConfigMaxLength: llmTopic.summaryConfigMaxLength,
                metadata: llmTopic.metadata
            }
        });

        await this._channelManager.postToChannel(
            topic.channel,
            llmTopic,
            from
        );

        console.log('[TopicModelExtended] CREATE_LLM_TOPIC_COMPLETE:', {
            ...debugInfo,
            topicId: topic.id,
            channelId: topic.channel,
            duration: Date.now() - startTime,
            state: 'complete'
        });

        return topic;
    }

    /**
     * Get LLM data for a topic from its channel
     */
    public async getLLMData(topic: Topic): Promise<LLMChannelData | undefined> {
        if (!topic.channel) {
            throw new Error('Topic has no channel');
        }
        const data = await this._channelManager.getObjectsWithType('LLMChannelData', {
            channelId: topic.channel,
            orderBy: Order.Descending,
            count: 1
        });
        return data[0]?.data as LLMChannelData;
    }

    /**
     * Update LLM data for a topic
     */
    public async updateLLMData(
        topic: Topic,
        llmData: Partial<Omit<LLMChannelData, '$type$'>>
    ): Promise<void> {
        if (!topic.channel) {
            throw new Error('Topic has no channel');
        }
        const currentData = await this.getLLMData(topic);
        if (!currentData) {
            throw new Error('No LLM data found for topic');
        }

        const updatedData: LLMChannelData = {
            ...currentData,
            ...llmData,
            lastInitialized: Date.now()
        };

        await this._channelManager.postToChannel(topic.channel, updatedData);
    }
} 