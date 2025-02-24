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
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import { ClaudeService } from '@src/services/ClaudeService';
import * as FileSystem from 'expo-file-system';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { doesPersonExistByEmail } from '@refinio/one.models/lib/misc/person.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions.js';
import { ILLMProvider } from './ILLMProvider';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { createIdentityWithProfile, createSomeoneWithDescription } from '../../utils/identity';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { TopicModelExtended } from '../../models/TopicModelExtended';
import type { LLMChannelData } from '../TopicModelExtended.js';
import { DEFAULT_SETTINGS } from '@src/settings/types';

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
    public readonly settingsModel: LLMSettingsModel;
    private readonly registry: ProviderRegistry;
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
        this.registry = ProviderRegistry.getInstance();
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
            // 2. Calculate IDs without creating objects
            console.log('[LLMManager] CALCULATING IDS:', {
                type,
                llmName: settings.llmName,
                timestamp: Date.now() - startTime,
                state: 'calculating_ids'
            });

            const { personId, topicId } = await this.createLLMContact(settings);
            
            console.log('[LLMManager] IDS CALCULATED:', {
                type,
                personId,
                topicId,
                timestamp: Date.now() - startTime,
                state: 'ids_ready'
            });

            // 3. Initialize specific provider
            if (type === 'anthropic') {
                console.log('[LLMManager] CLAUDE SERVICE INIT START:', {
                    llmName: settings.llmName,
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

            // Get provider capabilities
            const capabilities = this.registry.getProviderCapabilities(type);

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
                    capabilities,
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
            case 'huggingface':
                // Cleanup huggingface provider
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

        // Check if settings already exist
        const existingSettings = await this.settingsManager.getValue('llm');
        if (existingSettings?.providers && Object.keys(existingSettings.providers).length > 0) {
            console.log('[LLMManager] Using existing provider settings');
            return Object.values(existingSettings.providers);
        }

        // Store settings in the settings manager
        const providerSettings = {
            $type$: 'Settings.llm' as const,
            providers: Object.fromEntries(
                defaultConfigs.map(config => [
                    config.type,
                    {
                        ...config,
                        lastUpdated: Date.now()
                    }
                ])
            ),
            summaryConfig: {
                enabled: false,
                maxLength: 500
            }
        };
        console.log('[LLMManager] Storing initial provider settings:', providerSettings);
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

        if (this.claudeService) {
            await this.claudeService.shutdown();
        }

        // Create new Claude service instance
        this.claudeService = new ClaudeService(
            config,
            this.channelManager,
            this.ownerPersonId
        );
    }

    /**
     * Creates a complete LLM contact with identity and topic
     */
    public async createLLMContact(config: LLMSettings): Promise<{
        personId: SHA256IdHash<Person>;
        topicId: string;
    }> {
        try {
            // Create LLM metadata
            const metadata = await this.createLLMMetadata({
                llmName: config.llmName,
                modelType: config.type,
                temperature: config.temperature,
                maxTokens: config.maxTokens,
                backend: config.backend,
                threads: config.threads,
                path: config.modelPath,
                personId: this.ownerPersonId,
                apiKeyOwner: config.apiKeyOwner
            });

            // Create identity for LLM
            const personId = await this.createLLMIdentity(
                metadata.llmName,
                config.email || `${config.type}@lama.local`
            );

            // Create topic for LLM
            const baseTopic = await (this.topicModel as TopicModelExtended).createLLMTopic(
                this.ownerPersonId,
                personId,
                metadata
            );

            // Convert to LLM assistant topic using the metadata
            const aiTopicData = await convertToLLMAssistantTopic(baseTopic, metadata);
            const storedTopic = await storeVersionedObject(aiTopicData);

            return {
                personId,
                topicId: storedTopic.idHash
            };
        } catch (error) {
            console.error('[LLMManager] Failed to create LLM contact:', error);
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
            
            // Initialize default providers first if needed
            await this.initializeDefaultProviders();
            
            // Then initialize settings model which will use existing settings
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
                hasApiKey: !!settings?.apiKeyOwner,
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
     * Update model metadata
     */
    public async updateModel(metadata: LLM): Promise<void> {
        try {
            // Create updated metadata
            const updatedMetadata: LLM = {
                $type$: 'LLM',
                llmName: metadata.llmName || 'Unknown Model',
                modelType: metadata.modelType || 'local',
                architecture: metadata.architecture || 'unknown',
                parameters: metadata.parameters || 0,
                contextLength: metadata.contextLength || 4096,
                quantization: metadata.quantization || 'none',
                size: metadata.size,
                threads: metadata.threads,
                path: metadata.path,
                loaded: false,
                temperature: metadata.temperature || 0.7,
                maxTokens: metadata.maxTokens || 4096,
                capabilities: metadata.capabilities || ['chat', 'inference'],
                backend: metadata.backend,
                apiKeyOwner: metadata.apiKeyOwner,
                personId: metadata.personId,
                createdAt: new Date().toISOString(),
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: 0,
                deleted: false
            };

            // Store metadata in versioned object
            const storedMetadata = await storeVersionedObject(updatedMetadata);

            // Update provider settings if needed
            const currentSettings = await this.settingsManager.getValue('llm');
            if (currentSettings?.providers) {
                const providerSettings = currentSettings.providers[metadata.modelType];
                if (providerSettings) {
                    await this.updateProviderSettings(metadata.modelType, {
                        llmName: metadata.llmName,
                        temperature: metadata.temperature,
                        maxTokens: metadata.maxTokens,
                        capabilities: metadata.capabilities,
                        lastUpdated: Date.now()
                    });
                }
            }

            // Notify listeners
            this.onStateChange.emit('ready');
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
     * Get provider metadata including capabilities
     */
    public getProviderMetadata(providerId: LLMSettings['type']): {
        displayName: string;
        capabilities: LLMCapability[];
    } {
        const capabilities = this.registry.getProviderCapabilities(providerId);
        const displayName = providerId.charAt(0).toUpperCase() + providerId.slice(1);
        return {
            displayName,
            capabilities
        };
    }

    /**
     * Create LLM metadata
     */
    private async createLLMMetadata(config: {
        llmName: string;
        modelType: LLMSettings['type'];
        temperature: number;
        maxTokens: number;
        backend?: LLMBackend;
        threads?: number;
        path?: string;
        personId: SHA256IdHash<Person>;
        apiKeyOwner?: string;
    }): Promise<LLM> {
        const capabilities = this.registry.getProviderCapabilities(config.modelType);
        
        return {
            $type$: 'LLM',
            llmName: config.llmName,
            modelType: config.modelType,
            capabilities,
            personId: config.personId,
            temperature: config.temperature,
            maxTokens: config.maxTokens,
            lastInitialized: Date.now(),
            architecture: config.modelType === 'local' ? 'llama' : 'cloud',
            parameters: 0,
            contextLength: config.maxTokens,
            quantization: config.modelType === 'local' ? 'int8' : 'none',
            createdAt: new Date().toISOString(),
            lastUsed: new Date().toISOString(),
            usageCount: 0,
            deleted: false,
            size: 0,
            loaded: true
        };
    }

    /**
     * Create LLM identity
     */
    private async createLLMIdentity(
        name: string,
        email: string
    ): Promise<SHA256IdHash<Person>> {
        // Create identity for LLM
        const personId = await createSomeoneWithDescription(
            this.leuteModel,
            name,
            email
        );

        return personId;
    }

    /**
     * Update provider settings and handle activation
     */
    public async updateProviderSettings(
        providerId: LLMSettings['type'],
        settings: Partial<LLMSettings>
    ): Promise<void> {
        try {
            // Get current settings
            const currentSettings = await this.settingsManager.getValue('llm') || {
                $type$: 'Settings.llm',
                providers: {} as Record<LLMSettings['type'], LLMSettings>,
                apiKeys: {},
                summaryConfig: {
                    enabled: false,
                    maxLength: 500
                }
            };

            // Get current provider settings
            const currentProviderSettings = currentSettings.providers[providerId];
            if (!currentProviderSettings) {
                throw new Error(`No settings found for provider ${providerId}`);
            }

            // Create updated provider settings
            const updatedProviderSettings: LLMSettings = {
                ...currentProviderSettings,
                ...settings,
                lastUpdated: Date.now()
            };

            // Update settings in PropertyTree first
            await this.settingsManager.setValue('llm', {
                ...currentSettings,
                providers: {
                    ...currentSettings.providers,
                    [providerId]: updatedProviderSettings
                }
            });

            // Store in versioned storage
            await this.settingsModel.updateProviderSettings(providerId, settings);

            // Now handle activation changes with updated settings
            if (settings.enabled !== undefined && settings.enabled !== currentProviderSettings.enabled) {
                if (settings.enabled) {
                    // Attempting to enable - validate and activate with new settings
                    await this.activateProvider(providerId);
                } else {
                    // Disabling - deactivate first
                    await this.deactivateProvider(providerId);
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

    /**
     * Import a model from a file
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
            const llmMetadata = await this.createLLMMetadata({
                llmName: metadata.llmName || 'Unknown Model',
                modelType: metadata.modelType || 'local',
                temperature: metadata.temperature || 0.7,
                maxTokens: metadata.maxTokens || 4096,
                backend: metadata.backend,
                threads: metadata.threads,
                path: targetPath,
                personId: metadata.personId!,
                apiKeyOwner: metadata.apiKeyOwner
            });

            await this.updateModel(llmMetadata);
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }
} 