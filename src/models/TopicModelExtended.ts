import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { JournalEntry } from '../recipes/JournalRecipes';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { Channel } from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { LLMCapability } from '../recipes/llm';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { convertToLLMAssistantTopic } from '../recipes/llm';
import type { LLM } from '../recipes/llm';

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
     * Create a topic for LLM communication
     */
    public async createLLMTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>,
        llmData: LLM,
        channelOwner: SHA256IdHash<Person>
    ): Promise<Topic> {
        console.log('[TopicModelExtended] Creating LLM topic:', {
            from,
            to,
            llmName: llmData.llmName,
            modelType: llmData.modelType,
            channelOwner
        });

        // Create base topic
        const topic = await super.createOneToOneTopic(from, to, channelOwner);

        if (!topic.channel) {
            throw new Error('Topic created without channel ID');
        }

        // Create channel if it doesn't exist
        const channelExists = await this._channelManager.hasChannel(topic.channel, channelOwner);
        if (!channelExists) {
            console.log('[TopicModelExtended] Creating channel for topic:', topic.id);
            await this._channelManager.createChannel(topic.channel, channelOwner);
            console.log('[TopicModelExtended] Channel created for topic:', topic.id);
        }

        // Post LLM data to channel
        const llmChannelData: LLMChannelData = {
            $type$: 'LLMChannelData',
            llmName: llmData.llmName,
            modelType: llmData.modelType,
            capabilities: llmData.capabilities,
            personId: llmData.personId,
            temperature: llmData.temperature,
            maxTokens: llmData.maxTokens,
            lastInitialized: Date.now()
        };
        await this._channelManager.postToChannel(topic.channel, llmChannelData, channelOwner);
        console.log('[TopicModelExtended] Posted LLM data to channel:', topic.id);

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