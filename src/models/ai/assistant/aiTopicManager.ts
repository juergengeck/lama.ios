import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { LLMManager } from '../LLMManager';
import type { LLM } from '../../../types/llm';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { slugifyModelName } from '../../../utils/contactUtils';
import { SimpleOEvent, TopicModelWithCreateGroupTopic } from './utils';

// Placeholder for LLMSettingsManager and other utils that might be needed
// import { llmSettingsManager } from './LLMSettingsManager';
// import { createSystemMessage, hasSystemCertificate, addSystemCertificate } from '../../../utils/messageUtils';
// import { slugifyModelName } from '../../../utils/contactUtils';

export class AITopicManager {
    private topicModel: TopicModelWithCreateGroupTopic;
    private llmManager: LLMManager;
    private channelManager: ChannelManager;
    private leuteModel: LeuteModel;
    private personId: SHA256IdHash<Person>;
    private aiaModel: any; // Reference to the main AIAssistantModel for now

    // Properties to be managed by this class
    public topicDisplayNames: Record<string, string> = {};
    public topicLoadingState = new Map<string, boolean>();
    public onTopicLoadingStateChanged: SimpleOEvent<(topicId: string, isLoading: boolean) => void>;
    private _loggedMissingTopics = new Set<string>();
    public topicModelMap = new Map<string, string>();
    private _loggedReadinessState = new Set<string>();


    constructor(
        topicModel: TopicModelWithCreateGroupTopic,
        llmManager: LLMManager,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        personId: SHA256IdHash<Person>,
        aiaModel: any
    ) {
        this.topicModel = topicModel;
        this.llmManager = llmManager;
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
        this.personId = personId;
        this.aiaModel = aiaModel;
        this.onTopicLoadingStateChanged = new SimpleOEvent();
    }

    /**
     * Set loading state for a topic and notify listeners
     * @param topicId The ID of the topic
     * @param isLoading Whether the topic is loading
     */
    public setTopicLoadingState(topicId: string, isLoading: boolean): void {
        const currentState = this.topicLoadingState.get(topicId);
        if (currentState === isLoading) return; // No change
        
        console.log(`[AITopicManager] Setting topic loading state for ${topicId}: ${isLoading}`);
        this.topicLoadingState.set(topicId, isLoading);
        this.onTopicLoadingStateChanged.emit(topicId, isLoading);
    }

    /**
     * Check if a topic is currently loading
     * @param topicId The topic ID to check
     * @returns True if the topic is loading, false otherwise
     */
    public isTopicLoading(topicId: string): boolean {
        return this.topicLoadingState.get(topicId) || false;
    }

    /**
     * Gets display name for a topic
     * @param topicId ID of the topic
     * @returns Display name or undefined if not found
     */
    public getTopicDisplayName(topicId: string): string | undefined {
        return this.topicDisplayNames[topicId];
    }
    
    /**
     * Sets display name for a topic
     * @param topicId ID of the topic
     * @param name Display name to set
     */
    public setTopicDisplayName(topicId: string, name: string): void {
        this.topicDisplayNames[topicId] = name;
    }

    /**
     * Gets all AI topic IDs
     * @returns Array of AI topic IDs
     */
    public getAllAITopicIds(): string[] {
        return Array.from(this.topicModelMap.keys());
    }

    /**
     * Generates a display name for a topic based on model name or ID
     * @param modelNameOrId Name or ID of the model
     * @returns Generated display name
     */
    public generateTopicDisplayName(modelNameOrId: string): string {
        if (modelNameOrId.toLowerCase().startsWith('chat with')) {
        return modelNameOrId;
        }
        return `Chat with ${modelNameOrId}`;
    }

    /**
     * Get the topic ID for a model based on its name
     * @param modelName The name of the model
     * @returns The topic ID
     */
    public getTopicIdForModel(modelName: string): string {
        return `chat-with-${slugifyModelName(modelName)}`;
    }

    // Placeholder for methods that will be moved here, e.g.:
    // public async initializeAITopics(): Promise<void> { /* ... */ }
    // public async ensureTopicForModel(model: LLM): Promise<string> { /* ... */ }
    // ... etc.
} 