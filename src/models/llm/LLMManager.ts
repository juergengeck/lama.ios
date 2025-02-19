import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { LLM, LLMSettings, LLMAssistantTopic, convertToLLMAssistantTopic, LLMCapability, LLMBackend, ModelState } from '../../recipes/llm';
import { ProviderRegistry } from './providers/config';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { LLMSettingsModel } from '@src/models/LLMSettingsModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import { ClaudeService } from '@src/services/ClaudeService';
import * as FileSystem from 'expo-file-system';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { doesPersonExistByEmail } from '@refinio/one.models/lib/misc/person.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions.js';
import { ILLMProvider } from './ILLMProvider';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { createIdentityWithProfile, createSomeoneWithDescription, calculatePersonIdHash } from '../../utils/identity';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { TopicModelExtended } from '../../models/TopicModelExtended';

/**
 * Manager for LLM model lifecycle and resources
 * 
 * Handles:
 * - Provider lifecycle (init, load, unload)
 * - Runtime state management
 * - Integration with settings model for configuration
 */
export class LLMManager extends Model implements ILLMProvider {
    private static instance: LLMManager | null = null;
    private readonly settingsManager: SettingsManager;
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private readonly topicModel: TopicModel;
    private readonly ownerPersonId: SHA256IdHash<Person>;
    private readonly settingsModel: LLMSettingsModel;
    private claudeService: ClaudeService | null = null;
    private _modelState: ModelState = 'loading';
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
        this.settingsModel = new LLMSettingsModel(settingsManager, channelManager, this.ownerPersonId);
    }

    /**
     * Creates a journal entry and ensures it is persisted
     */
    private async createJournalEntry(entry: JournalEntry): Promise<void> {
        try {
            console.log('[LLMManager] Storing journal entry in versioned storage:', {
                type: entry.type,
                name: entry.name,
                timestamp: entry.timestamp,
                data: entry.data
            });
            
            // Store in versioned storage first
            const stored = await storeVersionedObject(entry);
            console.log('[LLMManager] Journal entry stored:', stored.obj);
            
            // Then post to channel
            console.log('[LLMManager] Posting journal entry to channel:', entry.type);
            await this.channelManager.postToChannel('journal', entry);
            
            console.log('[LLMManager] Journal entry created successfully:', {
                name: entry.name,
                type: entry.type
            });
        } catch (error) {
            console.error('[LLMManager] Failed to create journal entry:', error);
            if (error instanceof Error) {
                console.error('[LLMManager] Error details:', {
                    message: error.message,
                    stack: error.stack
                });
            }
            throw error;
        }
    }

    /**
     * Initialize provider with current settings
     */
    private async activateProvider(type: LLMSettings['type']): Promise<void> {
        const startTime = Date.now();
        console.log('[LLMManager] ACTIVATION START:', {
            type,
            timestamp: startTime,
            state: 'starting'
        });
        
        // 1. Get and validate settings
        const settings = await this.settingsModel.getSettings(type);
        console.log('[LLMManager] SETTINGS RETRIEVED:', {
            type,
            llmName: settings?.llmName,
            enabled: settings?.enabled,
            capabilities: settings?.capabilities,
            apiKeyOwner: settings?.apiKeyOwner || 'none',
            timestamp: Date.now() - startTime,
            state: 'settings_loaded'
        });

        if (!settings) {
            const error = `No settings found for provider ${type}`;
            console.error('[LLMManager] ACTIVATION FAILED:', {
                type,
                error,
                timestamp: Date.now() - startTime,
                state: 'error'
            });
            throw new Error(error);
        }

        try {
            // 2. Create/verify contact
            console.log('[LLMManager] CONTACT CREATION START:', {
                type,
                llmName: settings.llmName,
                timestamp: Date.now() - startTime,
                state: 'creating_contact'
            });

            const { personId, topicId } = await this.createLLMContact(settings);
            
            console.log('[LLMManager] CONTACT CREATED:', {
                type,
                personId,
                topicId,
                timestamp: Date.now() - startTime,
                state: 'contact_ready'
            });

            // 3. Initialize specific provider
            if (type === 'anthropic') {
                console.log('[LLMManager] CLAUDE SERVICE INIT START:', {
                    llmName: settings.llmName,
                    capabilities: settings.capabilities,
                    maxTokens: settings.maxTokens,
                    temperature: settings.temperature,
                    timestamp: Date.now() - startTime,
                    state: 'initializing_claude'
                });

                await this.initializeClaudeService(settings);
                
                console.log('[LLMManager] CLAUDE SERVICE READY:', {
                    type,
                    timestamp: Date.now() - startTime,
                    state: 'claude_ready'
                });
            }

            // 4. Create activation record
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
                    lastUpdated: settings.lastUpdated,
                    activationTime: Date.now() - startTime
                }
            };

            console.log('[LLMManager] STORING ACTIVATION RECORD:', {
                type,
                name: activationEntry.name,
                timestamp: Date.now() - startTime,
                state: 'storing_record'
            });

            await this.createJournalEntry(activationEntry);

            console.log('[LLMManager] ACTIVATION COMPLETE:', {
                type,
                duration: Date.now() - startTime,
                state: 'complete'
            });

        } catch (error) {
            console.error('[LLMManager] ACTIVATION FAILED:', {
                type,
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                timestamp: Date.now() - startTime,
                state: 'error'
            });
            throw error;
        }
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
    public async createLLMContact(config: LLMSettings): Promise<{
        personId: SHA256IdHash<Person>;
        topicId: string;
    }> {
        const startTime = Date.now();
        const email = `${config.llmName}@${config.type}.local`;
        
        console.log('[LLMManager] CONTACT CREATION START:', {
            llmName: config.llmName,
            type: config.type,
            email,
            capabilities: config.capabilities,
            backend: config.backend,
            timestamp: startTime,
            state: 'starting'
        });

        // 1. Create/get person with identity
        console.log('[LLMManager] CREATING IDENTITY:', {
            email,
            name: config.llmName,
            timestamp: Date.now() - startTime,
            state: 'creating_identity'
        });
        
        const personId = await this.createLLMIdentity(config.llmName, email);
        
        console.log('[LLMManager] IDENTITY READY:', {
            email,
            personId,
            timestamp: Date.now() - startTime,
            state: 'identity_ready'
        });

        // 2. Create/verify topic using one.models functionality
        console.log('[LLMManager] CHECKING EXISTING TOPIC:', {
            personId,
            timestamp: Date.now() - startTime,
            state: 'checking_topic'
        });

        // Use TopicModel's built-in query functionality
        const existingTopic = await this.topicModel.topics.queryById(personId.toString());
        let topic;

        if (!existingTopic) {
            console.log('[LLMManager] CREATING NEW TOPIC:', {
                owner: this.ownerPersonId,
                person: personId,
                timestamp: Date.now() - startTime,
                state: 'creating_topic'
            });
            
            // Create LLM topic with channel data
            topic = await (this.topicModel as TopicModelExtended).createLLMTopic(
                this.ownerPersonId,
                personId,
                {
                    llmName: config.llmName,
                    modelType: config.type,
                    capabilities: config.capabilities,
                    personId: personId,
                    temperature: config.temperature,
                    maxTokens: config.maxTokens,
                    lastInitialized: Date.now()
                },
                this.ownerPersonId  // Owner is the channel owner
            );
            
            console.log('[LLMManager] TOPIC CREATED:', {
                channel: topic.channel,
                id: topic.id,
                timestamp: Date.now() - startTime,
                state: 'topic_created'
            });
        } else {
            console.log('[LLMManager] USING EXISTING TOPIC:', {
                id: existingTopic.id,
                channel: existingTopic.channel,
                timestamp: Date.now() - startTime,
                state: 'topic_exists'
            });
            topic = existingTopic;
        }
        
        console.log('[LLMManager] CONTACT CREATION COMPLETE:', {
            personId,
            topicId: topic.id,
            duration: Date.now() - startTime,
            state: 'complete'
        });

        return {
            personId,
            topicId: topic.id
        };
    }

    /**
     * Creates a new LLM identity with profile or updates existing one
     */
    private async createLLMIdentity(name: string, email: string): Promise<SHA256IdHash<Person>> {
        console.log('[LLMManager] Creating/retrieving identity:', {
            name,
            email,
            leuteModel: !!this.leuteModel,
            state: 'starting'
        });

        try {
            // First check if identity exists
            const personId = await calculatePersonIdHash(email);
            console.log('[LLMManager] Calculated person ID:', {
                personId,
                state: 'id_calculated'
            });
            
            // Try to get existing Someone
            const someone = await this.leuteModel.getSomeone(personId);
            
            if (!someone) {
                console.log('[LLMManager] No Someone found, creating new identity:', {
                    personId,
                    state: 'creating_new'
                });
                
                // Create Someone with shallow identity
                const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(email);
                console.log('[LLMManager] Created Someone:', {
                    someoneId,
                    state: 'someone_created'
                });
                
                // Create profile
                const profile = await this.leuteModel.createProfileForPerson(personId, personId);
                console.log('[LLMManager] Created profile:', {
                    profileId: profile.idHash,
                    state: 'profile_created'
                });
                
                // Set name and status
                profile.personDescriptions = [{
                    $type$: 'PersonName',
                    name: name
                }];
                
                await profile.setStatus(name, 'lama.ai-assistant');
                await profile.saveAndLoad();
                
                // Add to contacts
                await this.leuteModel.addSomeoneElse(someoneId);
                
                console.log('[LLMManager] Identity setup complete:', {
                    personId,
                    state: 'complete'
                });
            } else {
                console.log('[LLMManager] Existing Someone found, updating:', {
                    someoneId: someone.idHash,
                    state: 'updating'
                });
                
                // Get or create profile
                const profile = await this.leuteModel.getMainProfile(personId);
                if (profile) {
                    console.log('[LLMManager] Updating existing profile:', {
                        profileId: profile.idHash,
                        state: 'updating_profile'
                    });
                    
                    await profile.setStatus(name, 'lama.ai-assistant');
                    await profile.saveAndLoad();
                } else {
                    console.log('[LLMManager] Creating new profile for existing Someone:', {
                        personId,
                        state: 'creating_profile'
                    });
                    
                    const newProfile = await this.leuteModel.createProfileForPerson(personId, personId);
                    newProfile.personDescriptions = [{
                        $type$: 'PersonName',
                        name: name
                    }];
                    
                    await newProfile.setStatus(name, 'lama.ai-assistant');
                    await newProfile.saveAndLoad();
                }
                
                // Ensure in contacts
                await this.leuteModel.addSomeoneElse(someone.idHash);
            }
            
            return personId;
        } catch (error) {
            console.error('[LLMManager] Error creating/updating identity:', {
                error,
                name,
                email,
                state: 'error'
            });
            throw error;
        }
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
        const startTime = Date.now();
        console.log('[LLMManager] INSTANCE REQUEST:', {
            ownerPersonId,
            hasInstance: !!LLMManager.instance,
            timestamp: startTime,
            state: 'starting'
        });

        if (!ownerPersonId) {
            console.error('[LLMManager] INSTANCE FAILED:', {
                error: 'Owner ID not available',
                timestamp: Date.now() - startTime,
                state: 'error'
            });
            throw new Error('Owner ID not available');
        }

        if (!LLMManager.instance) {
            console.log('[LLMManager] CREATING NEW INSTANCE:', {
                timestamp: Date.now() - startTime,
                state: 'creating'
            });

            LLMManager.instance = new LLMManager(
                ownerPersonId,
                channelManager,
                leuteModel,
                topicModel,
                settingsManager
            );

            console.log('[LLMManager] INITIALIZING NEW INSTANCE:', {
                timestamp: Date.now() - startTime,
                state: 'initializing'
            });

            await LLMManager.instance.init();

            console.log('[LLMManager] INSTANCE READY:', {
                duration: Date.now() - startTime,
                state: 'complete'
            });
        } else {
            console.log('[LLMManager] USING EXISTING INSTANCE:', {
                timestamp: Date.now() - startTime,
                state: 'existing'
            });
        }

        return LLMManager.instance;
    }

    /**
     * Initialize the manager
     */
    private async init(): Promise<void> {
        const startTime = Date.now();
        console.log('[LLMManager] INITIALIZATION START:', {
            isInitialized: this._isInitialized,
            isInitializing: this._isInitializing,
            timestamp: startTime,
            state: 'starting'
        });

        if (this._isInitialized || this._isInitializing) {
            console.log('[LLMManager] INITIALIZATION SKIPPED:', {
                reason: this._isInitialized ? 'already initialized' : 'in progress',
                timestamp: Date.now() - startTime,
                state: 'skipped'
            });
            return;
        }

        this._isInitializing = true;
        this.setModelState('loading');

        try {
            // 1. Initialize settings manager
            console.log('[LLMManager] CHECKING SETTINGS MANAGER:', {
                isInitialized: this.settingsManager.isInitialized(),
                timestamp: Date.now() - startTime,
                state: 'checking_settings'
            });

            if (!this.settingsManager.isInitialized()) {
                console.log('[LLMManager] INITIALIZING SETTINGS MANAGER:', {
                    timestamp: Date.now() - startTime,
                    state: 'settings_init'
                });
                await this.settingsManager.initialize();
            }

            // 2. Initialize settings model
            console.log('[LLMManager] INITIALIZING SETTINGS MODEL:', {
                timestamp: Date.now() - startTime,
                state: 'settings_model_init'
            });
            await this.settingsModel.initialize();

            this._isInitialized = true;
            this._isInitializing = false;
            this.setModelState('ready');

            console.log('[LLMManager] INITIALIZATION COMPLETE:', {
                duration: Date.now() - startTime,
                state: 'complete'
            });
        } catch (error) {
            this._isInitializing = false;
            this.setModelState('error');
            
            console.error('[LLMManager] INITIALIZATION FAILED:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                timestamp: Date.now() - startTime,
                state: 'error'
            });
            
            throw error;
        }
    }

    /**
     * Update manager state
     */
    private setModelState(newState: typeof this._modelState): void {
        if (this._modelState !== newState) {
            console.log('[LLMManager] STATE CHANGE:', {
                from: this._modelState,
                to: newState,
                timestamp: Date.now(),
                state: 'state_change'
            });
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
            this.setModelState('offline');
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
        const startTime = Date.now();
        console.log('[LLMManager] BEST MODEL INIT START:', {
            timestamp: startTime,
            state: 'starting'
        });

        try {
            console.log('[LLMManager] CHECKING ANTHROPIC SETTINGS:', {
                timestamp: Date.now() - startTime,
                state: 'checking_settings'
            });

            const settings = await this.settingsModel.getSettings('anthropic');
            console.log('[LLMManager] ANTHROPIC SETTINGS:', {
                enabled: settings?.enabled,
                hasApiKey: !!settings?.apiKey,
                timestamp: Date.now() - startTime,
                state: 'settings_checked'
            });

            if (settings?.enabled) {
                console.log('[LLMManager] ACTIVATING ANTHROPIC:', {
                    timestamp: Date.now() - startTime,
                    state: 'activating'
                });
                await this.activateProvider('anthropic');
            } else {
                console.log('[LLMManager] ANTHROPIC NOT ENABLED:', {
                    timestamp: Date.now() - startTime,
                    state: 'skipped'
                });
            }

            console.log('[LLMManager] BEST MODEL INIT COMPLETE:', {
                duration: Date.now() - startTime,
                state: 'complete'
            });
        } catch (error) {
            console.error('[LLMManager] BEST MODEL INIT FAILED:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                timestamp: Date.now() - startTime,
                state: 'error'
            });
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
     * Creates standardized LLM metadata
     */
    private createLLMMetadata(params: {
        llmName: string;
        modelType: 'local' | 'cloud' | 'anthropic' | 'openai';
        capabilities?: LLMCapability[];
        temperature?: number;
        maxTokens?: number;
        architecture?: string;
        parameters?: number;
        contextLength?: number;
        quantization?: string;
        size?: number;
        threads?: number;
        path?: string;
        personId: SHA256IdHash<Person>;
        apiKeyOwner?: string;
        backend?: LLMBackend;
    }): LLM {
        return {
            $type$: 'LLM',
            llmName: params.llmName,
            architecture: params.architecture || (params.modelType === 'anthropic' ? 'cloud' : 'unknown'),
            capabilities: params.capabilities || ['chat'],
            temperature: params.temperature || 0.7,
            maxTokens: params.maxTokens || 2048,
            parameters: params.parameters || 0,
            contextLength: params.contextLength || 8192,
            quantization: params.quantization || 'none',
            size: params.size || 0,
            threads: params.threads || 1,
            path: params.path || '',
            loaded: false,
            modelType: params.modelType,
            apiKeyOwner: params.apiKeyOwner,
            personId: params.personId,
            createdAt: new Date().toISOString(),
            lastInitialized: Date.now(),
            lastUsed: new Date().toISOString(),
            usageCount: 0,
            deleted: false,
            backend: params.modelType === 'anthropic' ? undefined : (params.backend || 'mlx')
        };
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
            await storeVersionedObject(this.createLLMMetadata({
                ...metadata,
                llmName: metadata.llmName || 'Unknown Model',
                modelType: metadata.modelType || 'local',
                personId: metadata.personId
            }));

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
        this.setModelState('offline');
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

            // Create and store model metadata
            await this.updateModel(this.createLLMMetadata({
                llmName: metadata.llmName || 'Unknown Model',
                modelType: metadata.modelType || 'local',
                architecture: metadata.architecture,
                capabilities: metadata.capabilities,
                temperature: metadata.temperature,
                maxTokens: metadata.maxTokens,
                parameters: metadata.parameters,
                contextLength: metadata.contextLength,
                quantization: metadata.quantization,
                size: fileInfo.size,
                threads: metadata.threads,
                path: targetPath,
                personId: metadata.personId!,
                apiKeyOwner: metadata.apiKeyOwner,
                backend: metadata.backend
            }));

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
                    await this.activateProvider(type);
                } else {
                    await this.deactivateProvider(type);
                }
            }
        } catch (error) {
            console.error('[LLMManager] Failed to update provider settings:', error);
            throw error;
        }
    }

    /**
     * Updates model status and metadata in a centralized way
     */
    private async updateModelStatus(metadata: LLM, status: ModelState): Promise<void> {
        try {
            // Update model metadata
            const updatedMetadata = {
                ...metadata,
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: (metadata.usageCount || 0) + 1,
                loaded: status === 'ready'
            };

            // Store updated metadata
            await this.updateModel(updatedMetadata);

            // Update profile status if available
            if (metadata.personId) {
                const profile = await this.leuteModel.getMainProfile(metadata.personId);
                if (profile) {
                    await profile.setStatus(status, 'lama.ai-assistant');
                    await profile.saveAndLoad();
                }
            }

            // Create status journal entry
            const statusEntry: JournalEntry = {
                $type$: 'JournalEntry',
                name: `llm-status-${status}`,
                timestamp: Date.now(),
                type: 'llm-status-changed',
                data: {
                    modelId: metadata.path || '',
                    llmName: metadata.llmName,
                    status,
                    timestamp: Date.now()
                }
            };
            await this.createJournalEntry(statusEntry);

        } catch (error) {
            console.error('[LLMManager] Failed to update model status:', error);
            throw error;
        }
    }

    /**
     * Centralized model initialization
     */
    private async initializeModel(metadata: LLM): Promise<void> {
        const startTime = Date.now();
        console.log('[LLMManager] MODEL INIT START:', {
            llmName: metadata.llmName,
            modelType: metadata.modelType,
            timestamp: startTime,
            state: 'starting'
        });

        try {
            // Update status to loading
            await this.updateModelStatus(metadata, 'loading');

            // Create/verify identity
            const email = `${metadata.llmName}@${metadata.modelType}.local`;
            const personId = await this.createLLMIdentity(metadata.llmName, email);
            metadata.personId = personId;

            // Store updated metadata
            await this.updateModel(metadata);

            // Update status to ready
            await this.updateModelStatus(metadata, 'ready');

            console.log('[LLMManager] MODEL INIT COMPLETE:', {
                llmName: metadata.llmName,
                personId,
                duration: Date.now() - startTime,
                state: 'complete'
            });

        } catch (error) {
            console.error('[LLMManager] MODEL INIT FAILED:', {
                llmName: metadata.llmName,
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                timestamp: Date.now() - startTime,
                state: 'error'
            });

            // Update status to error
            await this.updateModelStatus(metadata, 'error');
            throw error;
        }
    }
} 