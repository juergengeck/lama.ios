import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { JournalEntry } from '../recipes/JournalRecipes';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { LLMCapability } from '../recipes/llm';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { convertToLLMAssistantTopic } from '../recipes/llm';
import type { LLM } from '../recipes/llm';

// Register LLMChannelData as a valid type
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        LLMChannelData: LLMChannelData;
    }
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

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super(channelManager, leuteModel);
        this._channelManager = channelManager;
    }

    /**
     * Create a one-to-one topic and log it in the journal
     */
    public async createOneToOneTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<Topic> {
        console.log('[TopicModelExtended] Creating one-to-one topic:', {
            from,
            to,
            channelOwner
        });

        // Create the topic using the parent method
        const topic = await super.createOneToOneTopic(from, to, channelOwner);
        console.log('[TopicModelExtended] Topic created:', topic.id);

        try {
            // Create journal entry after topic is successfully created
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
            console.log('[TopicModelExtended] Creating journal entry for topic:', topic.id);
            await this._channelManager.postToChannel('journal', journalEntry);
            console.log('[TopicModelExtended] Journal entry created for topic:', topic.id);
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
     * Create a topic for LLM chat and store LLM data in the channel
     */
    public async createLLMTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>,
        llmData: Omit<LLMChannelData, '$type$'>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<Topic> {
        console.log('[TopicModelExtended] Creating LLM topic:', {
            from,
            to,
            llmData,
            channelOwner
        });

        // Create standard one-to-one topic
        const topic = await this.createOneToOneTopic(from, to, channelOwner);
        
        // Wait for channel to be ready
        await new Promise<void>((resolve) => {
            const checkChannel = async () => {
                try {
                    const exists = await this._channelManager.hasChannel(topic.channel, from);
                    if (exists) {
                        resolve();
                    } else {
                        setTimeout(checkChannel, 100);
                    }
                } catch (e) {
                    setTimeout(checkChannel, 100);
                }
            };
            checkChannel();
        });

        // Store LLM data in the channel
        const llmChannelData: LLMChannelData = {
            $type$: 'LLMChannelData',
            ...llmData
        };

        await this._channelManager.postToChannel(topic.channel, llmChannelData);
        console.log('[TopicModelExtended] LLM data stored in channel:', topic.channel);

        // Create and store LLM metadata
        const llmMetadata: LLM = {
            $type$: 'LLM',
            llmName: llmData.llmName,
            modelType: llmData.modelType,
            capabilities: llmData.capabilities,
            temperature: llmData.temperature,
            maxTokens: llmData.maxTokens,
            personId: llmData.personId,
            parameters: 0,
            contextLength: llmData.maxTokens,
            createdAt: new Date().toISOString(),
            lastInitialized: llmData.lastInitialized,
            lastUsed: new Date().toISOString(),
            usageCount: 0,
            deleted: false,
            size: 0,
            loaded: true,
            architecture: llmData.modelType === 'local' ? 'llama' : 'cloud',
            quantization: llmData.modelType === 'local' ? 'int8' : 'none'
        };

        // Convert to LLM assistant topic
        const aiTopicData = await convertToLLMAssistantTopic(topic, llmMetadata);
        await storeVersionedObject(aiTopicData);
        await this._channelManager.postToChannel(topic.channel, aiTopicData);

        return topic;
    }

    /**
     * Get LLM data for a topic from its channel
     */
    public async getLLMData(topic: Topic): Promise<LLMChannelData | undefined> {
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