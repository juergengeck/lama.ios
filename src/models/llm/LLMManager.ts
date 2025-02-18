import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SettingsManager } from '@src/settings/SettingsManager';
import type { LLMSettings, LLMAssistantTopic } from '@src/recipes/llm';
import { ProviderRegistry } from './providers/config';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import ChannelManager, { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { LLM } from '@src/recipes/llm';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { LLMSettingsModel } from '@src/models/LLMSettingsModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import { ClaudeService } from '@src/services/ClaudeService';
import * as FileSystem from 'expo-file-system';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { generateNewIdentity } from '@refinio/one.models/lib/misc/IdentityExchange.js';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import { calculatePersonIdHash } from '@src/utils/identity';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import { createSomeoneWithDescription } from '@src/utils/identity';
import type { PersonName, PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';

/**
 * Manager for LLM model lifecycle and resources
 * 
 * Handles:
 * - Provider lifecycle (init, load, unload)
 * - Runtime state management
 * - Integration with settings model for configuration
 */
export class LLMManager extends Model {
    private static instance: LLMManager | null = null;
    private readonly settingsManager: SettingsManager;
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private readonly topicModel: TopicModel;
    private readonly ownerPersonId: SHA256IdHash<Person>;
    private readonly settingsModel: LLMSettingsModel;
    private claudeService: ClaudeService | null = null;
    private _modelState: 'initializing' | 'ready' | 'error' | 'shutdown' = 'initializing';
    private _isInitialized = false;
    private _isInitializing = false;
    private _isShuttingDown = false;
    private _currentModel: LLM | null = null;
    
    // Event emitters
    public readonly onError = new OEvent<(error: Error) => void>();
    public readonly onStateChange = new OEvent<(state: typeof this._modelState) => void>();

    constructor(
        ownerPersonId: SHA256IdHash<Person>,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        settingsManager: SettingsManager
    ) {
        super();
        this.ownerPersonId = ownerPersonId;
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
        this.topicModel = topicModel;
        this.settingsManager = settingsManager;
        this.settingsModel = new LLMSettingsModel(settingsManager, channelManager);
    }

    /**
     * Creates a journal entry and ensures it is persisted
     */
    private async createJournalEntry(entry: JournalEntry): Promise<void> {
        try {
            // Store in versioned storage first
            await storeVersionedObject(entry);
            
            // Then post to channel
            await this.channelManager.postToChannel('journal', entry);
            
            console.log('[LLMManager] Created journal entry:', {
                name: entry.name,
                type: entry.type
            });
        } catch (error) {
            console.error('[LLMManager] Failed to create journal entry:', error);
            throw error;
        }
    }

    /**
     * Initialize provider with current settings
     */
    private async activateProvider(type: LLMSettings['type']): Promise<void> {
        console.log('[LLMManager] Activating provider:', type);
        
        const settings = await this.settingsModel.getSettings(type);
        if (!settings) {
            console.error('[LLMManager] No settings found for provider:', type);
            throw new Error(`No settings found for provider ${type}`);
        }

        // Create contact and topic if needed
        const { personId, topicId } = await this.createLLMContact(settings);

        // Initialize provider based on type
        if (type === 'anthropic') {
            console.log('[LLMManager] Initializing Claude service');
            await this.initializeClaudeService(settings);
            console.log('[LLMManager] Claude service initialized');
        }

        // Create journal entry for provider activation with detailed metadata
        const activationEntry: JournalEntry = {
            $type$: 'JournalEntry',
            name: `llm-provider-${type}-activated`,
            timestamp: Date.now(),
            type: 'llm-provider-activated',
            data: {
                providerId: type,
                llmName: settings.llmName,
                personId,
                topicId,
                capabilities: settings.capabilities,
                email: settings.email,
                endpoint: settings.endpoint,
                organization: settings.organization,
                temperature: settings.temperature,
                maxTokens: settings.maxTokens,
                threads: settings.threads,
                batchSize: settings.batchSize,
                backend: settings.backend,
                lastUpdated: settings.lastUpdated
            }
        };
        await this.createJournalEntry(activationEntry);
    }

    /**
     * Cleanup provider resources
     */
    private async deactivateProvider(type: LLMSettings['type']): Promise<void> {
        switch (type) {
            case 'anthropic':
                if (this.claudeService) {
                    await this.claudeService.shutdown();
                    this.claudeService = null;
                }
                break;
            case 'openai':
                // Cleanup OpenAI provider
                break;
            case 'cloud':
                // Cleanup cloud provider
                break;
            case 'local':
                // Cleanup local provider
                break;
        }
    }

    /**
     * Initialize default providers on startup
     */
    public async initializeDefaultProviders(): Promise<LLMSettings[]> {
        console.log('[LLMManager] Initializing default providers');
        const registry = ProviderRegistry.getInstance();
        const defaultConfigs = registry.getOrderedDefaultSettings();
        console.log('[LLMManager] Created default configs:', defaultConfigs.map(s => s.type));

        // Store settings in the settings manager
        const providerSettings = {
            $type$: 'Settings.llm' as const,
            providers: Object.fromEntries(
                defaultConfigs.map(config => [
                    config.type,
                    {
                        ...config,
                        capabilities: config.capabilities || ['chat', 'inference'],
                        lastUpdated: Date.now()
                    }
                ])
            ),
            summaryConfig: {
                enabled: false,
                maxLength: 500
            }
        };
        console.log('[LLMManager] Storing provider settings:', providerSettings);
        await this.settingsManager.setValue('llm', providerSettings);

        return defaultConfigs;
    }

    /**
     * Initialize the Claude service
     */
    private async initializeClaudeService(config: LLMSettings): Promise<void> {
        if (config.type !== 'anthropic') {
            throw new Error('Invalid settings type for Claude service');
        }

        try {
            this.claudeService = new ClaudeService(
                config,
                this.channelManager,
                this.ownerPersonId
            );
        } catch (error) {
            console.error('[LLMManager] Claude service initialization failed:', error);
            throw error;
        }
    }

    /**
     * Creates a complete LLM contact with identity and topic
     */
    private async createLLMContact(config: LLMSettings): Promise<{
        personId: SHA256IdHash<Person>;
        topicId: string;
    }> {
        console.log('[LLMManager] Creating LLM contact for config:', {
            type: config.type,
            llmName: config.llmName,
            enabled: config.enabled,
            email: config.email,
            apiKey: config.apiKey ? '[HIDDEN]' : undefined
        });

        // Calculate email for identity - use standardized format for LLM contacts
        const llmEmail = `${config.llmName?.toLowerCase().replace(/[^a-z0-9]/g, '-')}@${config.type}.local`;
        console.log('[LLMManager] Using standardized email for LLM identity:', llmEmail);

        // Create or get existing identity
        const personId = await this.createLLMIdentity(config.llmName || 'Unknown Model', llmEmail);
        console.log('[LLMManager] Created/Retrieved LLM identity:', personId);

        // Store API key owner's email in settings if provided
        if (config.email && config.email !== llmEmail) {
            await this.settingsModel.updateSettings(config.type, {
                apiKeyOwner: config.email
            });
        }

        // Ensure journal channel exists
        const hasJournalChannel = await this.channelManager.hasChannel('journal', this.ownerPersonId);
        console.log('[LLMManager] Journal channel exists:', hasJournalChannel);
        
        if (!hasJournalChannel) {
            console.log('[LLMManager] Creating journal channel');
            await this.channelManager.createChannel('journal', this.ownerPersonId);
            console.log('[LLMManager] Journal channel created');
        }

        // Check if topic already exists
        const existingTopics = await this.topicModel.topics.queryById(personId.toString());
        console.log('[LLMManager] Existing topic for channel:', existingTopics ? 'found' : 'not found');

        if (existingTopics) {
            console.log('[LLMManager] Using existing topic:', existingTopics.id);
            return {
                personId,
                topicId: existingTopics.id
            };
        }

        // Create AI topic
        console.log('[LLMManager] Creating one-to-one topic with:', {
            owner: this.ownerPersonId,
            person: personId
        });
        
        const topic = await this.topicModel.createOneToOneTopic(
            this.ownerPersonId,
            personId,
            personId  // Channel owner should be the AI, not the user
        );
        console.log('[LLMManager] Created topic:', topic.id);

        // Configure as AI topic
        const aiTopic: LLMAssistantTopic = {
            ...topic,
            $type$: 'Topic' as const,
            type: 'ai-assistant',
            name: config.llmName || 'Unknown Model',
            capabilities: config.capabilities || ['chat'],
            summary: {
                config: {
                    enabled: false,
                    maxLength: 500
                }
            },
            metadata: {
                $type$: 'LLM' as const,
                llmName: config.llmName || 'Unknown Model',
                architecture: '',
                parameters: 0,
                contextLength: 4096,
                quantization: '',
                temperature: config.temperature || 0.7,
                maxTokens: config.maxTokens || 2048,
                capabilities: config.capabilities || ['chat'],
                modelType: config.type,
                personId,
                createdAt: new Date().toISOString(),
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: 0,
                deleted: false
            }
        };

        try {
            // Store configured topic and ensure persistence
            console.log('[LLMManager] Storing AI topic');
            const storedTopic = await storeVersionedObject(aiTopic);
            console.log('[LLMManager] Topic stored, posting to channel:', topic.id);
            await this.channelManager.postToChannel(personId.toString(), storedTopic.obj);
            console.log('[LLMManager] Topic posted to channel');

            // Create journal entry for contact creation
            const contactCreationEntry: JournalEntry = {
                $type$: 'JournalEntry',
                name: `llm-contact-${config.llmName}`,
                timestamp: Date.now(),
                type: 'llm-contact-created',
                data: {
                    providerId: config.type,
                    llmName: config.llmName,
                    personId,
                    topicId: topic.id,
                    capabilities: config.capabilities,
                    email: llmEmail,
                    architecture: aiTopic.metadata.architecture,
                    contextLength: aiTopic.metadata.contextLength,
                    temperature: aiTopic.metadata.temperature,
                    maxTokens: aiTopic.metadata.maxTokens
                }
            };
            console.log('[LLMManager] Creating journal entry for contact creation');
            await this.createJournalEntry(contactCreationEntry);
            console.log('[LLMManager] Contact creation complete');

            return {
                personId,
                topicId: topic.id
            };
        } catch (error) {
            console.error('[LLMManager] Failed to create topic:', error);
            throw error;
        }
    }

    /**
     * Creates a new LLM identity using one.core helpers
     */
    private async createLLMIdentity(name: string, email: string): Promise<SHA256IdHash<Person>> {
        console.log('[LLMManager] Creating/retrieving identity for:', { name, email });
        
        // Create or get existing identity with profile
        const someone = await createSomeoneWithDescription(
            this.leuteModel,
            name,
            email
        );
        console.log('[LLMManager] Created/retrieved someone:', someone);

        // Update the profile with AI-specific status
        const profile = await this.leuteModel.getMainProfile(someone);
        console.log('[LLMManager] Retrieved profile:', profile ? 'exists' : 'missing');
        
        if (profile) {
            console.log('[LLMManager] Setting AI status for profile');
            await profile.setStatus(name, 'lama.ai-assistant');
            await profile.saveAndLoad();
            console.log('[LLMManager] Profile updated and saved');
        } else {
            console.warn('[LLMManager] No profile found for identity');
        }

        return someone;
    }

    /**
     * Gets or creates the singleton instance
     */
    public static async getInstance(
        ownerPersonId: SHA256IdHash<Person>,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        settingsManager: SettingsManager
    ): Promise<LLMManager> {
        if (!ownerPersonId) {
            throw new Error('Owner ID not available');
        }

        if (!LLMManager.instance) {
            LLMManager.instance = new LLMManager(
                ownerPersonId,
                channelManager,
                leuteModel,
                topicModel,
                settingsManager
            );
            await LLMManager.instance.init();
        }

        return LLMManager.instance;
    }

    /**
     * Initialize the manager
     */
    private async init(): Promise<void> {
        if (this._isInitialized || this._isInitializing) return;

        this._isInitializing = true;
        this.setModelState('initializing');

        try {
            // Ensure settings manager is initialized
            if (!this.settingsManager.isInitialized()) {
                await this.settingsManager.initialize();
            }

            // Initialize settings model
            await this.settingsModel.initialize();

            // Ensure profile settings exist
            const profile = await this.settingsManager.getValue('profile');
            if (!profile) {
                console.log('[LLMManager] Initializing profile settings...');
                await this.settingsManager.setValue('profile', {
                    $type$: 'Settings.profile',
                    name: '',
                    email: '',
                    avatar: ''
                });
            }

            this._isInitialized = true;
            this._isInitializing = false;
            this.setModelState('ready');
        } catch (error) {
            this._isInitializing = false;
            this.setModelState('error');
            throw error;
        }
    }

    /**
     * Update manager state
     */
    private setModelState(newState: typeof this._modelState): void {
        if (this._modelState !== newState) {
            this._modelState = newState;
            this.onStateChange.emit(newState);
        }
    }

    /**
     * Clean up resources
     */
    public async shutdown(): Promise<void> {
        if (this._isShuttingDown) return;

        this._isShuttingDown = true;
        try {
            if (this.claudeService) {
                await this.claudeService.shutdown();
                this.claudeService = null;
            }

            this._isInitialized = false;
            this._isInitializing = false;
            this.setModelState('shutdown');
        } finally {
            this._isShuttingDown = false;
        }
    }

    /**
     * Gets the current model instance
     */
    public async getModel(): Promise<AIAssistantModel> {
        if (!this._isInitialized) {
            throw new Error('LLM manager not initialized');
        }

        const model = new AIAssistantModel(
            this.topicModel,
            this.leuteModel,
            this.channelManager,
            this.ownerPersonId,
            this.ownerPersonId as unknown as SHA256IdHash<Profile>,
            this.settingsManager
        );
        await model.initializeAI(this);
        return model;
    }

    /**
     * Initialize the best available model based on settings
     */
    public async initializeBestModel(): Promise<void> {
        try {
            const settings = await this.settingsModel.getSettings('anthropic');
            if (settings?.enabled) {
                await this.activateProvider('anthropic');
            }
        } catch (error) {
            console.warn('[LLMManager] Auto-load failed:', error);
            throw error;
        }
    }

    /**
     * Get the current model configuration
     */
    public getCurrentModel(): LLM | null {
        return this._currentModel;
    }

    /**
     * Update model configuration
     */
    public async updateModel(metadata: LLM): Promise<void> {
        if (!metadata.personId) {
            throw new Error('Model configuration must include personId');
        }

        try {
            // Get provider settings to ensure we have the latest config
            const settings = await this.settingsManager.getValue('llm');
            const providerId = metadata.modelType || 'local';
            const providerSettings = settings?.providers?.[providerId];
            
            if (!providerSettings) {
                throw new Error(`Provider settings not found for ${providerId}`);
            }

            // Store metadata in versioned object
            await storeVersionedObject({
                ...metadata,
                llmName: metadata.llmName || 'Unknown Model'
            } as LLM);

            // Update provider settings if needed
            const updatedProviderSettings = {
                ...providerSettings,
                lastUpdated: Date.now()
            };

            // Only update if there are changes
            if (JSON.stringify(providerSettings) !== JSON.stringify(updatedProviderSettings)) {
                await this.settingsManager.setValue('llm', {
                    ...settings,
                    providers: {
                        ...settings.providers,
                        [providerId]: updatedProviderSettings
                    }
                });
            }

            this._currentModel = metadata;
        } catch (error) {
            console.error('[LLMManager] Failed to update model:', error);
            throw error;
        }
    }

    /**
     * Clean up model resources
     */
    public async cleanup(): Promise<void> {
        this._currentModel = null;
        this.setModelState('shutdown');
    }

    /**
     * Gets metadata for a specific provider
     */
    public async getProviderMetadata(providerId: string): Promise<{
        displayName: string;
        capabilities: string[];
    }> {
        const providerInfo: Record<string, {displayName: string; capabilities: string[]}> = {
            'anthropic': {
                displayName: 'Claude AI',
            capabilities: ['chat', 'completion']
            },
            'openai': {
                displayName: 'OpenAI',
                capabilities: ['chat', 'completion']
            },
            'cloud': {
                displayName: 'Cloud Service',
                capabilities: ['chat', 'completion']
            },
            'local': {
                displayName: 'Local Model',
                capabilities: ['chat', 'completion']
            }
        };

        return providerInfo[providerId] || {
            displayName: providerId,
            capabilities: ['chat']
        };
    }

    /**
     * Imports a model from a file
     */
    public async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void> {
        try {
            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('File not found or size unknown');
            }

            // Create models directory if it doesn't exist
            const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

            // Determine filename and path
            const filename = metadata.llmName ? `${metadata.llmName}.gguf` : 'model.gguf';
            const targetPath = `${modelDir}/${filename}`;

            // Copy file
            await FileSystem.copyAsync({
                from: fileUri,
                to: targetPath
            });

            // Create model metadata
            const modelMetadata: LLM = {
              $type$: 'LLM',
              llmName: metadata.llmName || 'Unknown Model',
              architecture: metadata.architecture || 'unknown',
              capabilities: metadata.capabilities || ['chat', 'inference'],
              temperature: metadata.temperature || 0.7,
              maxTokens: metadata.maxTokens || 2048,
              parameters: metadata.parameters || 0,
              contextLength: metadata.contextLength || 2048,
              quantization: metadata.quantization || 'unknown',
              size: fileInfo.size,
              threads: metadata.threads || 4,
              path: targetPath,
              loaded: false,
              modelType: metadata.modelType || 'local',
              apiKeyOwner: metadata.apiKeyOwner,
              personId: metadata.personId!,
              createdAt: new Date().toISOString(),
              lastInitialized: Date.now(),
              lastUsed: new Date().toISOString(),
              usageCount: 0,
              deleted: false,
              backend: metadata.modelType === 'anthropic' ? undefined : 'mlx'
            };

            await this.updateModel(modelMetadata);

        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Update provider settings and handle activation
     */
    public async updateProviderSettings(type: LLMSettings['type'], update: Partial<LLMSettings>): Promise<void> {
        try {
            // Update settings
            await this.settingsModel.updateSettings(type, update);

            // If this is an activation-related change, handle it
            if (update.enabled !== undefined) {
                const settings = await this.settingsModel.getSettings(type);
                if (settings?.enabled) {
                    try {
                        await this.activateProvider(type);
                    } catch (error) {
                        // If person already exists, that's fine - just log and continue
                        if (error instanceof Error && error.message.includes('Person already exists')) {
                            console.log(`[LLMManager] Using existing contact for provider ${type}`);
                        } else {
                            throw error;
                        }
                    }
                } else {
                    await this.deactivateProvider(type);
                }
            }
        } catch (error) {
            // Only propagate errors that aren't "Person already exists"
            if (!(error instanceof Error && error.message.includes('Person already exists'))) {
                console.error('[LLMManager] Failed to update provider settings:', error);
                throw error;
            }
        }
    }
} 