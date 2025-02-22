import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ChannelInfo } from '@refinio/one.models/lib/recipes/ChannelRecipes.js';
import type { LLMChannelData } from '../models/TopicModelExtended';
import type { JournalEntry } from '../recipes/JournalRecipes';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { LLM } from '../recipes/llm';

// Declare our types in the ONE.core namespace
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        LLMChannelData: LLMChannelData;
        Message: Message;
    }
}

// Define the union type for all object types that can be posted to channels
type OneObjectTypes = LLMChannelData | JournalEntry | ChatMessage;

// Augment ChannelManager types to properly handle owner patterns
declare module '@refinio/one.models/lib/models/ChannelManager.js' {
    interface ChannelManager {
        // Channel operations with optional owner
        hasChannel(channelId: string, owner?: SHA256IdHash<Person>): Promise<boolean>;
        createChannel(channelId: string, owner?: SHA256IdHash<Person>): Promise<SHA256IdHash<ChannelInfo>>;
        
        // Post operations with optional owner and metadata
        postToChannel<T extends OneObjectTypes>(
            channelId: string,
            data: T,
            channelOwner?: SHA256IdHash<Person>,
            timestamp?: number,
            author?: SHA256IdHash<Person>
        ): Promise<void>;
    }
}

// Augment TopicModel types for LLM functionality
declare module '@refinio/one.models/lib/models/Chat/TopicModel.js' {
    interface TopicModel {
        createLLMTopic(
            from: SHA256IdHash<Person>,
            to: SHA256IdHash<Person>,
            llmData: LLM,  // Takes LLM type and converts internally to LLMChannelData
            owner?: SHA256IdHash<Person>
        ): Promise<Topic>;
    }
} 