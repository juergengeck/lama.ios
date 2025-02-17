import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { createSomeoneWithDescription } from '@src/utils/identity';

// Core storage and object handling
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { 
    storeVersionedObject, 
    getObjectByIdHash, 
    getObjectByIdObj, 
    getCurrentVersion,
    type VersionedObjectResult 
} from '@refinio/one.core/lib/storage-versioned-objects.js';
import { iterateObjects } from '@refinio/one.core/lib/util/iterate-objects.js';
import { createError } from '@refinio/one.core/lib/errors.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { ensureIdHash, type SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';

// Core type definitions
import type { 
    Person,
    Recipe,
    OneObjectTypeNames,
    OneVersionedObjectTypes
} from '@refinio/one.core/lib/recipes.js';

// Local types and implementations
import type { LLM } from '@src/recipes/llm';
import { LLMRecipe } from '@src/recipes/llm';
import type { 
    LLMCapability, 
    LLMSummaryConfig, 
    LLMProvider, 
    GenerateParams, 
    GenerateResult, 
    LLMBackend, 
    LLMInfo,
    LLMSettings 
} from '@src/types/llm';

// External dependencies
import * as FileSystem from 'expo-file-system';

// One.models dependencies
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { Asset } from 'expo-asset';
import * as Buffer from '@refinio/one.core/lib/system/expo/buffer';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { convertIdentityToProfile } from '@refinio/one.models/lib/misc/IdentityExchange';
import { APP_CONFIG } from '@src/config/app';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { PersonName } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import { SettingKeys } from '@src/settings/keys';
import { LLMSettingsModel } from '@src/models/LLMSettingsModel';
import { LLMProviderModel, type LLMProviderState } from '@src/providers/llm/LLMProviderModel';
import type { Settings } from '@src/settings/types';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { ProviderRegistry } from '@src/providers/llm/config';
import { AnthropicProviderModel } from '@src/providers/llm/AnthropicProviderModel';
import { OpenAIProviderModel } from '@src/providers/llm/OpenAIProviderModel';
import { HuggingFaceProviderModel } from '@src/providers/llm/HuggingFaceProviderModel';
import { CloudProviderModel } from '@src/providers/llm/CloudProviderModel';
import { LocalProviderModel } from '@src/providers/llm/LocalProviderModel';
import { createLruMap, type LruMapObj } from '@refinio/one.core/lib/util/lru-map.js';
import { OneEventSource } from '@refinio/one.core/lib/util/one-event-source.js';
import { Semaphore } from '@refinio/one.core/lib/util/semaphore.js';
import { generateNewIdentity } from '@refinio/one.models/lib/misc/IdentityExchange.js';
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { ClaudeService } from '@src/services/ClaudeService';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { LamaOneModel } from '@src/models/LamaOneModel';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';

/**
 * LLM Manager - Core class for managing Large Language Models (LLMs)
 * 
 * This class handles:
 * - LLM lifecycle management (initialization, loading, unloading)
 * - Provider configuration and settings
 * - LLM identity and profile management
 * - Storage and versioning of LLM metadata
 * - Integration with the journal system for logging LLM events
 * - Communication with various LLM providers (Anthropic, OpenAI, etc.)
 */

/**
 * Known LLM definition with validation info
 * Used to validate and verify LLM files during import
 */
export interface KnownModelDefinition {
    /** Unique LLM identifier */
    id: string;
    /** Human-readable LLM name */
    name: string;
    /** LLM architecture (e.g., 'llama', 'qwen') */
    architecture: string;
    /** Expected file size in bytes for validation */
    size: number;
    /** Expected SHA256 hash for integrity verification */
    hash?: string;
    /** Download URL for LLM weights */
    url: string;
    /** Number of LLM parameters */
    parameters: number;
    /** Maximum context length in tokens */
    contextLength: number;
    /** Recommended number of threads for optimal performance */
    threads: number;
    /** Quantization method used (e.g., 'int8', 'q4_k_m') */
    quantization?: string;
}

/**
 * Pre-defined known LLMs that can be downloaded and validated
 * These LLMs are verified to work with our system and come with
 * pre-configured settings for optimal performance
 */
const KNOWN_LLMS: LLM[] = [
    {
        $type$: 'LLM',
        $version$: 1,
        id: 'tinyllama-1.1b-coreml',
        name: 'TinyLlama 1.1B (CoreML)',
        architecture: 'llama',
        capabilities: ['chat', 'inference'],
        temperature: 0.7,
        maxTokens: 2048,
        parameters: 1_100_000_000,
        contextLength: 2048,
        quantization: 'int8',
        createdAt: new Date().toISOString(),
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>,
        deleted: false,
        backend: 'coreml' as LLMBackend,
        llmName: 'tinyllama-1.1b-coreml',
        modelType: 'local'
    },
    {
        $type$: 'LLM',
        $version$: 1,
        id: 'tinyllama-1.1b-gguf',
        name: 'TinyLlama 1.1B',
        architecture: 'llama',
        capabilities: ['chat', 'inference'],
        temperature: 0.7,
        maxTokens: 2048,
        parameters: 1_100_000_000,
        contextLength: 2048,
        quantization: 'q4_k_m',
        createdAt: new Date().toISOString(),
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>,
        deleted: false,
        backend: 'llama' as LLMBackend,
        llmName: 'tinyllama-1.1b-gguf',
        modelType: 'local'
    }
];

/**
 * Event emitted when a new LLM is imported into the system
 * Used to notify UI and other components about LLM availability
 */
export interface ModelImportedEvent {
    /** Name of the imported LLM file */
    filename: string;
    /** Complete LLM metadata */
    metadata: LLM;
}

/**
 * Event emitted when LLM loading state changes
 * Used to track and display LLM initialization progress
 */
export interface ModelLoadingEvent {
    /** Unique LLM identifier */
    llmId: string;
    /** Current loading state */
    state: 'loading' | 'ready' | 'error';
    /** Error message if loading failed */
    error?: string;
}

/**
 * Metadata about an LLM's technical specifications
 * Used for LLM initialization and resource allocation
 */
interface LLMMetadata {
    /** LLM architecture type */
    architecture: string;
    /** Maximum context length in tokens */
    contextLength: number;
    /** Number of LLM parameters */
    parameters: number;
    /** Quantization method used */
    quantization: string;
    /** Recommended thread count */
    threads: number;
    /** Backend used for LLM execution */
    backend: LLMBackend;
}

interface VersionedLLMMetadata extends LLMMetadata {
    $type$: 'LLMMetadata';
    $version$: number;
    modelId: string;
}

/**
 * Possible states for the LLM manager
 * Used to track the overall system state
 */
export type LLMManagerState = 'initializing' | 'ready' | 'error' | 'shutdown';

/**
 * Manager for LLM model lifecycle and resources
 * 
 * This class is responsible for:
 * - Managing the lifecycle of LLM models (initialization, loading, unloading)
 * - Handling provider configurations and settings
 * - Managing model identities and profiles
 * - Integrating with the journal system for event logging
 * - Coordinating communication between different LLM providers
 * 
 * The manager is initialized with the app owner's identity and maintains
 * singleton instance to ensure consistent state across the application.
 */
export class LLMManager extends Model {
    /** Singleton instance of the LLM manager */
    private static instance: LLMManager | null = null;
    
    /** Map of model IDs to their loading states */
    private loadingModels = new Map<string, boolean>();
    
    /** Settings manager for handling provider configurations */
    private readonly settingsManager: SettingsManager;
    
    /** Claude service instance for Anthropic API integration */
    private claudeService: ClaudeService | null = null;

    /** Promise for tracking initialization */
    private initializationPromise: Promise<void> | null = null;
    
    /** Current model configuration */
    private _currentModel: LLM | null = null;
    
    // Event emitters for various state changes
    /** Emitted when a new model is imported */
    public readonly onModelImported = new OEvent<(metadata: LLM) => void>();
    /** Emitted when the list of available models changes */
    public readonly onModelsUpdated = new OEvent<() => void>();
    /** Emitted when a model's loading state changes */
    public readonly onModelLoadingStateChanged = new OEvent<(event: ModelLoadingEvent) => void>();
    /** Emitted when an error occurs */
    public readonly onError = new OEvent<(error: Error) => void>();
    /** Emitted when the manager's state changes */
    public readonly onStateChange = new OEvent<(state: LLMManagerState) => void>();

    // State management
    /** Current state of the LLM manager */
    private _modelState: LLMManagerState = 'initializing';
    /** Whether the manager has been initialized */
    private _isInitialized: boolean = false;
    /** Whether the manager is shutting down */
    private _isShuttingDown = false;
    /** Whether the manager is currently initializing */
    private _isInitializing = false;
    /** Map of provider IDs to their model instances */
    private providers = new Map<string, LLMProviderModel>();
    /** Settings model for managing provider configurations */
    private settingsModel: LLMSettingsModel;

    // Dependencies
    /** Model for managing user identities and relationships */
    private readonly leuteModel: LeuteModel;
    /** Manager for handling communication channels */
    private readonly channelManager: ChannelManager;
    /** Model for managing chat topics */
    private readonly topicModel: TopicModel;
    /** ID of the app owner */
    private readonly ownerPersonId: SHA256IdHash<Person>;

    private readonly identityLock = new Semaphore();

    /**
     * Creates a new instance of the LLM manager
     * 
     * @param ownerPersonId - ID of the app owner
     * @param channelManager - Manager for communication channels
     * @param leuteModel - Model for user identities
     * @param topicModel - Model for chat topics
     * @param settingsManager - Manager for app settings
     */
    constructor(
        ownerPersonId: SHA256IdHash<Person>,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        settingsManager: SettingsManager
    ) {
        super();
        console.log('[LLMManager] Creating instance');

        this.ownerPersonId = ownerPersonId;
        this.leuteModel = leuteModel;
        this.channelManager = channelManager;
        this.topicModel = topicModel;
        this.settingsManager = settingsManager;
        this.settingsModel = new LLMSettingsModel(settingsManager);

        // Register for object events to track model updates
        objectEvents.onNewVersion(
            (result: VersionedObjectResult<LLM>) => {
                if (result.obj.$type$ === 'LLM') {
                    this.onModelsUpdated.emit();
                }
            },
            'LLMManager.onModelsUpdated',
            '*'  // Listen for all types since we filter in the callback
        );

        console.log('[LLMManager] Instance created');
    }

    /**
     * Gets the current state of the LLM manager
     * 
     * @returns The current manager state
     */
    public getModelState(): LLMManagerState {
        return this._modelState;
    }

    /**
     * Updates the manager's state and notifies listeners
     * 
     * @param newState - The new state to set
     */
    private setModelState(newState: LLMManagerState): void {
        if (this._modelState !== newState) {
            console.log('[LLMManager] State change:', this._modelState, '->', newState);
            this._modelState = newState;
            this.onStateChange.emit(newState);

            // Map manager state to Model state
            switch (newState) {
                case 'ready':
                    this.state.triggerEvent('init');
                    break;
                case 'shutdown':
                    this.state.triggerEvent('shutdown');
                    break;
            }
        }
    }

    /**
     * Gets or creates the singleton instance of the LLM manager
     * 
     * This method ensures only one LLMManager instance exists at a time:
     * 1. Checks for existing instance
     * 2. Waits for shutdown if instance is shutting down
     * 3. Cleans up old instance if owner changed
     * 4. Creates new instance if needed
     * 
     * The singleton pattern ensures consistent state and resource management
     * across the application.
     * 
     * @param ownerPersonId - ID of the app owner
     * @param channelManager - Manager for communication channels
     * @param leuteModel - Model for user identities
     * @param topicModel - Model for chat topics
     * @param settingsManager - Manager for app settings
     * @returns The singleton LLM manager instance
     * @throws Error if initialization fails
     */
    public static async getInstance(
        ownerPersonId: SHA256IdHash<Person>,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        settingsManager: SettingsManager
    ): Promise<LLMManager> {
        if (!ownerPersonId) {
            console.error('[LLMManager] Owner ID not provided');
            throw new Error('Owner ID not available');
        }

        try {
            // If we have an existing instance, check if it needs cleanup
            if (LLMManager.instance) {
                if (LLMManager.instance._isShuttingDown) {
                    console.log('[LLMManager] Waiting for existing instance to shut down...');
                    // Wait for shutdown to complete by checking state
                    await new Promise<void>((resolve) => {
                        const instance = LLMManager.instance;
                        if (!instance) {
                            resolve();
                            return;
                        }

                        const unsubscribe = instance.onStateChange.listen((state) => {
                            if (state === 'shutdown') {
                                unsubscribe();
                                resolve();
                            }
                        });

                        // Check current state
                        if (!instance._isShuttingDown) {
                            unsubscribe();
                            resolve();
                        }
                    });
                }
                
                // If instance exists but has different owner, clean it up
                if (LLMManager.instance.ownerPersonId !== ownerPersonId) {
                    console.log('[LLMManager] Owner changed, cleaning up existing instance');
                    await LLMManager.instance.shutdown();
                    LLMManager.instance = null;
                }
            }

            // Create new instance if needed
            if (!LLMManager.instance) {
                console.log('[LLMManager] Creating instance');
                LLMManager.instance = new LLMManager(ownerPersonId, channelManager, leuteModel, topicModel, settingsManager);
                console.log('[LLMManager] Instance created');
                await LLMManager.instance.init();
            }

            return LLMManager.instance;
        } catch (error) {
            // If initialization fails, clean up
            if (LLMManager.instance) {
                try {
                    await LLMManager.instance.shutdown();
                } catch (cleanupError) {
                    console.error('[LLMManager] Cleanup after failed init:', cleanupError);
                }
                LLMManager.instance = null;
            }
            throw error;
        }
    }

    /**
     * Initializes the LLM manager
     * 
     * This method:
     * - Sets up the journal channel for logging
     * - Initializes stored provider configurations
     * - Establishes connections with LLM providers
     * - Prepares the system for model operations
     * 
     * @throws Error if initialization fails
     */
    public async init(): Promise<void> {
        if (this._isInitialized) {
            console.log('[LLMManager] Already initialized');
            return;
        }

        if (this._isInitializing) {
            console.log('[LLMManager] Initialization already in progress');
            return;
        }

        this._isInitializing = true;
        console.log('[LLMManager] Starting initialization');
        this.setModelState('initializing');

        try {
            // Initialize stored providers first
            console.log('[LLMManager] Initializing providers...');
            await this.initializeStoredProviders();

            // Mark as initialized and ready
            this._isInitialized = true;
            this._isInitializing = false;
            this.setModelState('ready');
            console.log('[LLMManager] Initialization complete');

        } catch (error) {
            this._isInitializing = false;
            console.error('[LLMManager] Initialization failed:', error);
            this.setModelState('error');
            throw error;
        }
    }

    /**
     * Handles errors by updating state and notifying listeners
     * 
     * @param error - The error that occurred
     */
    private handleError(error: Error): void {
        console.error('[LLMManager] Error:', error);
        this.setModelState('error');
        this.onError.emit(error);
    }

    /**
     * Shuts down the LLM manager
     * 
     * This method:
     * - Cleans up provider connections
     * - Releases system resources
     * - Resets internal state
     * 
     * @throws Error if shutdown fails
     */
    public async shutdown(): Promise<void> {
        if (this._isShuttingDown) {
            console.log('[LLMManager] Shutdown already in progress');
            return;
        }

        this._isShuttingDown = true;
        console.log('[LLMManager] Starting shutdown');

        try {
            // Cleanup Claude service if it exists
            if (this.claudeService) {
                this.claudeService = null;
            }

            // Reset state
            this._isInitialized = false;
            this._isInitializing = false;
            this.setModelState('shutdown');
            
            console.log('[LLMManager] Shutdown complete');
        } catch (error) {
            console.error('[LLMManager] Shutdown failed:', error);
            throw error;
        } finally {
            this._isShuttingDown = false;
        }
    }

    /**
     * Constructs a consistent email for an LLM identity
     * 
     * Uses the model's actual name with provider domain:
     * - claude@anthropic.local
     * - gpt4@openai.local
     * - r1@deepseek.local
     * - o3@openai.local
     * 
     * @param model The model name (e.g. 'claude', 'gpt4', 'r1')
     * @param type The provider type (e.g. 'anthropic', 'openai')
     * @returns Normalized email address for AI identity
     * @private
     */
    private constructLLMEmail(model: string, type: string): string {
        if (!type || !model) {
            throw new Error('Both model and provider type are required for email construction');
        }
        return `${model.toLowerCase()}@${type.toLowerCase()}.local`;
    }

    /**
     * Core method to import a model from any source
     * 
     * This method handles:
     * - File copying and validation
     * - Metadata extraction and verification
     * - Model registration and storage
     * - Identity creation for the model
     * - Journal entry creation
     * 
     * @param params - Import parameters including source path, target path, metadata, and file info
     * @returns The imported model's metadata
     * @throws Error if import fails
     * @private
     */
    private async importModelCore(params: {
        sourcePath: string;
        targetPath: string;
        metadata: Partial<LLM>;
        providerConfig: LLMSettings;
        fileInfo: { size: number };
    }): Promise<LLM> {
        const { sourcePath, targetPath, metadata, providerConfig, fileInfo } = params;

        try {
            // Copy file to our storage if needed
            if (sourcePath !== targetPath) {
                console.log('[LLMManager] Copying file to:', targetPath);
                await FileSystem.copyAsync({ from: sourcePath, to: targetPath });
                console.log('[LLMManager] File copied successfully');
            }

            // Read GGUF header
            const ggufInfo = await this.readGGUFHeader(targetPath);

            // Generate model ID
            const modelId = await calculateIdHashOfObj({
                $type$: 'LLM',
                name: metadata.name || 'Unknown Model',
                timestamp: Date.now()
            });

            // Check if model already exists and get personId
            const existingModels = await this.listLLMs();
            const existingModel = existingModels.find(m => m.name === metadata.name);
            const personId = existingModel ? existingModel.personId : 
                            await this.createLLMIdentity(
                                metadata.name || 'Unknown Model',
                                this.constructLLMEmail(metadata.name || 'unknown', providerConfig.type)
                            );

            // Create complete metadata
            const importMetadata: LLM = {
                $type$: 'LLM',
                $version$: 1,
                id: modelId,
                name: metadata.name || 'Unknown Model',
                architecture: metadata.architecture || ggufInfo.architecture || 'unknown',
                capabilities: metadata.capabilities || ['chat', 'inference'],
                temperature: metadata.temperature || 0.7,
                maxTokens: metadata.maxTokens || 2048,
                parameters: metadata.parameters || ggufInfo.parameters || 0,
                contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
                quantization: metadata.quantization || ggufInfo.quantization || 'unknown',
                createdAt: new Date().toISOString(),
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: 0,
                personId: personId,
                deleted: false,
                backend: metadata.modelType === 'anthropic' ? undefined : 'mlx',
                llmName: metadata.llmName || 'Unknown Model',
                modelType: metadata.modelType || 'local',
                apiKeyOwner: metadata.apiKeyOwner,
            };

            // Store metadata
            const result = await this.storeModelData(importMetadata);

            // Store provider config
            const updatedConfig: LLMSettings = {
                ...providerConfig,
                modelPath: targetPath,
                lastUpdated: Date.now(),
                capabilities: providerConfig.capabilities || ['chat', 'inference']
            };

            // Get current settings
            const currentSettings = await this.settingsManager.getValue('llm') || {
                providers: {},
                summaryConfig: {
                    enabled: false,
                    maxLength: 500,
                    version: 1
                },
                version: 1
            };

            // Update settings
            await this.settingsManager.setValue('llm', {
                ...currentSettings,
                providers: {
                    ...currentSettings.providers,
                    [providerConfig.type]: updatedConfig
                }
            });

            // Create journal entry
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                name: `model-imported-${Date.now()}`,
                timestamp: Date.now(),
                type: 'llm-model-imported',
                data: {
                    name: importMetadata.name,
                    llmName: importMetadata.llmName,
                    providerType: providerConfig.type,
                    architecture: importMetadata.architecture,
                    capabilities: importMetadata.capabilities,
                    parameters: importMetadata.parameters
                }
            };
            await this.channelManager.postToChannel('journal', journalEntry);

            // Create model topic
            await this.createModelTopic(importMetadata);

            // Emit events
            this.onModelImported.emit(importMetadata);
            this.onModelsUpdated.emit();

            return importMetadata;
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Imports a model from a URL
     * 
     * This method:
     * - Downloads the model file
     * - Validates it against known models if specified
     * - Imports it using the core import method
     * 
     * @param url - URL to download the model from
     * @param knownModelId - Optional ID to validate against known models
     * @returns The imported model's metadata
     * @throws Error if import fails or validation fails
     */
    async importFromUrl(url: string, knownModelId?: string): Promise<LLM> {
        try {
            console.log('[LLMManager] Starting model import from:', url);
            
            // If knownModelId is provided, validate URL against known model
            let knownModel: LLM | undefined;
            if (knownModelId) {
                knownModel = KNOWN_LLMS.find((m: LLM) => m.id === knownModelId);
                if (!knownModel) {
                    throw new Error(`Unknown model: ${knownModelId}`);
                }
            }

            // Download to temp file first
            const tempDir = `${await getStorageDir(STORAGE.PRIVATE)}/temp`;
            await FileSystem.makeDirectoryAsync(tempDir, { intermediates: true });
            const tempPath = `${tempDir}/download.gguf`;
            
            const downloadResult = await FileSystem.downloadAsync(url, tempPath);
            if (downloadResult.status !== 200) {
                throw new Error(`Download failed with status ${downloadResult.status}`);
            }

            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(tempPath, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('Downloaded file not found or size unknown');
            }

            // Create models directory if it doesn't exist
            const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

            // Determine path
            const destPath = `${modelDir}/${url.split('/').pop() || 'model.gguf'}`;

            // Create provider config
            const providerConfig: LLMSettings = {
                $type$: 'LLMSettings',
                $version$: 1,
                type: 'local',
                name: 'local',
                llmName: 'local',
                modelPath: destPath,
                lastUpdated: Date.now(),
                enabled: false,
                temperature: 0.7,
                maxTokens: 2048,
                capabilities: ['chat', 'completion']
            };

            // Import using core method
            const result = await this.importModelCore({
                sourcePath: tempPath,
                targetPath: destPath,
                metadata: knownModel || {
                    name: url.split('/').pop()?.replace(/\.gguf$/, '') || 'Unknown Model'
                },
                providerConfig,
                fileInfo
            });

            // Clean up temp file
            await FileSystem.deleteAsync(tempPath);

            return result;
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Imports a model from a file
     * 
     * This method:
     * - Extracts metadata from the file
     * - Validates the file format and content
     * - Copies the file to storage
     * - Creates model metadata and identity
     * 
     * @param fileUri - URI of the file to import
     * @param metadata - Partial metadata to use for the model
     * @throws Error if import fails
     */
    async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void> {
        try {
            console.log('[LLMManager] Starting model import from file:', {
                fileUri,
                metadata: {
                    ...metadata,
                    $type$: metadata.$type$,
                    name: metadata.name
                }
            });

            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('File not found or size unknown');
            }

            // Create models directory if it doesn't exist
            const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

            // Determine filename and path
            const filename = metadata.name ? `${metadata.name}.gguf` : 'model.gguf';
            const targetPath = `${modelDir}/${filename}`;

            // Import using core method
            const model = await this.importModelCore({
                sourcePath: fileUri,
                targetPath,
                metadata,
                providerConfig: {
                    $type$: 'LLMSettings',
                    $version$: 1,
                    type: 'local',
                    name: 'local',
                    llmName: 'local',
                    modelPath: targetPath,
                    lastUpdated: Date.now(),
                    enabled: false,
                    temperature: 0.7,
                    maxTokens: 2048,
                    capabilities: ['chat', 'completion']
                },
                fileInfo
            });
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Gets the file path for an LLM by its version hash
     * 
     * @param versionHash - Version hash of the LLM
     * @returns Absolute path to the LLM file
     * @throws Error if LLM not found
     */
    async getLLMPath(versionHash: string): Promise<string> {
        const modelDir = `${await getStorageDir('private')}/models`;
        const llm = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
        if (!llm?.obj.id) {
            throw new Error('LLM not found');
        }

        // Get provider config from settings
        const settings = await this.settingsManager.getValue('llm');
        const config = settings?.providers?.['local'];
        if (!config?.modelPath) {
            throw new Error('Model path not found in provider config');
        }

        return config.modelPath;
    }

    /**
     * Extracts metadata from a model filename
     * 
     * Parses information like:
     * - Model family and architecture
     * - Parameter count
     * - Quantization method
     * 
     * Example: tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf
     * 
     * @param filename - Name of the model file
     * @returns Partial metadata extracted from filename
     * @private
     */
    private extractMetadataFromFilename(filename: string): Partial<LLM> {
        const metadata: Partial<LLM> = {
            name: filename.replace(/\.gguf$/, ''),
            architecture: 'unknown',
            parameters: 0,
            contextLength: 2048,
            quantization: 'unknown'
        };

        // Extract model family and size
        const matches = filename.match(/^([a-zA-Z]+)[-_](\d+\.?\d*[bB])/);
        if (matches) {
            const modelFamily = matches[1].toLowerCase();
            const sizeStr = matches[2].toLowerCase();
            
            // Set architecture based on model family
            if (modelFamily.includes('llama')) {
                metadata.architecture = 'llama';
            } else if (modelFamily.includes('qwen')) {
                metadata.architecture = 'qwen2';
            }

            // Parse parameters (e.g., 1.1b -> 1100000000)
            const paramSize = parseFloat(sizeStr);
            if (!isNaN(paramSize)) {
                metadata.parameters = Math.round(paramSize * 1000000000);
            }
        }

        // Extract quantization
        const quantMatch = filename.match(/[qQ]\d+_[kK]_[mM]/i);
        if (quantMatch) {
            metadata.quantization = quantMatch[0].toUpperCase();
        }

        return metadata;
    }

    /**
     * Lists all LLMs owned by the current user
     * 
     * @returns Array of LLM metadata objects
     */
    async listLLMs(): Promise<LLM[]> {
        try {
            const dir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            
            // Create models directory if it doesn't exist
            const dirInfo = await FileSystem.getInfoAsync(dir);
            if (!dirInfo.exists) {
                await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
                return []; // Return empty array for first run
            }
            
            const models: LLM[] = [];
            const files = await FileSystem.readDirectoryAsync(dir);
            
            for (const file of files) {
                if (!file.endsWith('.json')) continue;
                try {
                    const path = `${dir}/${file}`;
                    const content = await FileSystem.readAsStringAsync(path);
                    const model = JSON.parse(content);
                    // Type guard for LLM objects
                    if (model && typeof model === 'object' && '$type$' in model && 
                        model.$type$ === 'LLM' && !model.deleted) {
                        models.push(model as LLM);
                    }
                } catch (err) {
                    console.warn('Failed to read model file:', file, err);
                }
            }
            
            return models;
        } catch (err) {
            console.log('[LLMManager] Note: No models available yet:', err);
            return []; // Return empty array instead of throwing
        }
    }

    /**
     * Deletes an LLM and its associated resources
     * 
     * This method:
     * - Marks the LLM as deleted in metadata
     * - Removes the LLM file from storage
     * - Updates the LLM list
     * 
     * @param llmId - ID of the LLM to delete
     */
    async deleteLLM(llmId: string): Promise<void> {
        const model = await this.findModel(llmId);
        if (!model) return;

        model.deleted = true;
        await this.storeModelData(model);

        // Get provider config to find file path
        const settings = await this.settingsManager.getValue('llm');
        const config = settings?.providers?.['local'];
        if (config?.modelPath) {
            try {
                await FileSystem.deleteAsync(config.modelPath);
            } catch (err) {
                console.warn('Failed to delete model file:', err);
            }
        }

        this.onModelsUpdated.emit();
    }

    /**
     * Finds a model by its version hash
     * 
     * @param versionHash - Version hash of the model
     * @returns Model metadata if found, undefined otherwise
     * @private
     */
    private async findModel(versionHash: string): Promise<LLM | undefined> {
        const model = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
        return model?.obj;
    }

    /**
     * Gets the list of known (pre-defined) models
     * 
     * @returns Array of known model definitions
     */
    getKnownLLMs(): LLM[] {
        return KNOWN_LLMS;
    }

    /**
     * Finds a known model by its ID
     * 
     * @param id - ID of the known model to find
     * @returns Model definition if found, undefined otherwise
     */
    findKnownLLM(id: string): LLM | undefined {
        return KNOWN_LLMS.find(m => m.name === id);
    }

    /**
     * Validates model metadata against known models
     * 
     * Checks:
     * - Architecture matches expected type
     * - Parameter count matches specification
     * - Capabilities match expected set
     * 
     * @param metadata - Model metadata to validate
     * @returns Validation result with any issues found
     */
    validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLM; issues: string[] } {
        const issues: string[] = [];
        
        // Find matching known model
        const knownModel = KNOWN_LLMS.find((m: LLM) => 
            m.id === metadata.data.id ||
            m.name === metadata.data.name
        );
        
        if (!knownModel) {
            return { valid: false, issues: ['Unknown model'] };
        }

        // Validate architecture
        if (metadata.data.architecture !== knownModel.architecture) {
            issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.data.architecture}`);
        }

        // Validate parameters
        if (metadata.data.parameters !== knownModel.parameters) {
            issues.push(`Parameters mismatch: expected ${knownModel.parameters}, got ${metadata.data.parameters}`);
        }

        // Validate capabilities
        const missingCapabilities = knownModel.capabilities.filter(c => !metadata.data.capabilities.includes(c));
        if (missingCapabilities.length > 0) {
            issues.push(`Missing capabilities: ${missingCapabilities.join(', ')}`);
        }

        return {
            valid: issues.length === 0,
            knownModel,
            issues
        };
    }

    /**
     * Reads and parses GGUF header information from a model file
     * 
     * Extracts:
     * - Model architecture
     * - Context length
     * - Parameter count
     * - Quantization method
     * - Backend requirements
     * 
     * @param filePath - Path to the model file
     * @returns Model metadata from header
     * @private
     */
    private async readGGUFHeader(filePath: string): Promise<LLMInfo> {
        // Use LamaOneModel instead
        const model = new LamaOneModel(filePath);
        try {
            await model.initialize(); // Wait for initialization
            const info = await model.getModelInfo();
            const backend = info.backend as LLMBackend;
            return {
                name: info.name || 'Unknown Model',
                path: filePath,
                size: info.size || 0,
                backend: backend || 'llama',
                device: 'cpu',
                capabilities: ['chat'],
                architecture: 'llama',  // Default for now
                contextLength: 2048,    // Default for now
                parameters: info.size,
                quantization: backend === 'mlx' ? 'int8' : 'unknown',
                threads: 4            // Default thread count
            };
        } finally {
            // Clean up resources
            await model.destroy();
        }
    }

    /**
     * Stores a model and returns its version hash
     * 
     * This method:
     * - Stores metadata in versioned storage
     * - Updates model list
     * 
     * @param model - Model metadata to store
     * @param metadata - Additional model metadata
     * @returns Version hash of stored model
     * @private
     */
    private async storeModelData(model: LLM, metadata: Partial<LLMMetadata> | null = null): Promise<string> {
        // Merge metadata with model data if provided
        const modelToStore: LLM = {
            ...model,
            architecture: metadata?.architecture || model.architecture,
            contextLength: metadata?.contextLength || model.contextLength,
            parameters: metadata?.parameters || model.parameters,
            quantization: metadata?.quantization || model.quantization || 'int8',
            threads: metadata?.threads || model.threads || 4,
            backend: metadata?.backend || 'llama'
        };
        
        // Store model metadata
        const result = await storeVersionedObject(modelToStore);
        
        // Emit update event after storage operation completes
        this.onModelsUpdated.emit();
        
        return result.hash;
    }

    /**
     * Use this method instead of direct storage calls
     * @param modelId - ID of the model to load
     * @returns The loaded model and its metadata
     * @private
     */
    private async loadModelData(modelId: string): Promise<{model: LLM, metadata?: VersionedLLMMetadata}> {
        const model = await getObjectByIdHash<LLM>(modelId as SHA256IdHash<LLM>);
        if (!model?.obj) {
            throw new Error('Model not found');
        }
        
        try {
            // Create a minimal metadata object for lookup
            const metadataLookup: Partial<VersionedLLMMetadata> = {
                $type$: 'LLMMetadata',
                $version$: 1,
                modelId
            };

            const result = await getObjectByIdObj(metadataLookup);
            
            if (!result?.obj) {
                return { model: model.obj };
            }

            // Create validated metadata from the stored object
            const validatedMetadata: VersionedLLMMetadata = {
                $type$: 'LLMMetadata',
                $version$: 1,
                modelId,
                architecture: 'unknown',
                contextLength: 2048,
                parameters: 0,
                quantization: 'unknown',
                threads: 4,
                backend: 'llama',
                ...result.obj // Overlay any existing values
            };

            return { model: model.obj, metadata: validatedMetadata };
        } catch (error) {
            // Metadata is optional
            return { model: model.obj };
        }
    }

    /**
     * Creates a one-to-one topic for communication with the model
     * 
     * This method:
     * 1. Gets the owner's main profile
     * 2. Creates a dedicated chat topic between owner and model
     * 3. Sets up proper ownership and permissions
     * 4. Configures the topic as an AI topic with metadata
     * 
     * The topic enables direct communication with the model through
     * the messaging system.
     * 
     * @param metadata - Model metadata for topic creation
     * @private
     */
    private async createModelTopic(metadata: LLM): Promise<void> {
        console.log('[LLMManager] Creating model topic:', {
            llmName: metadata.name,
            personId: metadata.personId
        });

        try {
            // Get owner's main profile
            const me = await this.leuteModel.me();
            const profile = await me.mainProfile();
            
            if (!profile) {
                throw new Error('Owner profile not found');
            }
            
            // Create topic with owner as channel owner
            console.log('[LLMManager] Creating one-to-one topic between:', {
                owner: this.ownerPersonId,
                model: metadata.personId
            });

            const topic = await this.topicModel.createOneToOneTopic(
                this.ownerPersonId,
                metadata.personId,
                this.ownerPersonId
            );

            // Configure as AI topic with metadata
            const aiTopic = {
                ...topic,
                type: 'ai-assistant' as const,
                capabilities: metadata.capabilities || [],
                summary: {
                    config: {
                        enabled: true,
                        maxTokens: metadata.maxTokens || 4096,
                        temperature: metadata.temperature || 0.7
                    }
                },
                metadata: metadata
            };

            // Store configured topic
            const storedTopic = await storeVersionedObject(aiTopic);
            await this.channelManager.postToChannel(topic.id, storedTopic.obj);

            // Create journal entry
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                name: `topic-created-${Date.now()}`,
                timestamp: Date.now(),
                type: 'topic-created',
                data: {
                    topicId: topic.id,
                    provider: metadata.modelType,
                    llmName: metadata.name,
                    participants: {
                        owner: this.ownerPersonId,
                        assistant: metadata.personId
                    }
                }
            };

            const storedEntry = await storeVersionedObject(journalEntry);
            await this.channelManager.postToChannel('journal', storedEntry.obj);

            console.log('[LLMManager] Topic created successfully:', {
                topic: topic.id,
                llmName: metadata.name
            });

        } catch (error) {
            console.error('[LLMManager] Failed to create model topic:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                llmName: metadata.name,
                personId: metadata.personId
            });
            throw error;
        }
    }

    /**
     * Create a new LLM identity
     */
    public async createLLMIdentity(name: string, email: string): Promise<SHA256IdHash<Person>> {
        const { public: identity } = await generateNewIdentity(undefined, email);
        return createPerson(email);
    }

    /**
     * Checks if a model is currently in the loading state
     * 
     * @param modelId - ID of the model to check
     * @returns True if the model is loading, false otherwise
     */
    isModelLoading(modelId: string): boolean {
        return this.loadingModels.get(modelId) || false;
    }

    /**
     * Wait for initialization to complete
     * @returns Promise that resolves when initialization is complete
     * @throws Error if initialization fails
     */
    public async waitForInitialization(): Promise<void> {
        if (this._isInitialized) return;
        if (this.initializationPromise) {
            return this.initializationPromise;
        }
        throw new Error('LLMManager not initializing');
    }

    /**
     * Check if the manager is initialized
     */
    public get isInitialized(): boolean {
        return this._isInitialized;
    }

    /**
     * Initialize stored providers from versioned objects
     */
    public async initializeStoredProviders(): Promise<void> {
        if (this._isInitialized) return;

        try {
            console.log('[LLMManager] initializeStoredProviders: Starting initialization');
            this._modelState = 'initializing';
            this.onStateChange.emit('initializing');

            // Get stored provider configs from settings
            const settings = await this.settingsManager.getValue('llm');
            console.log('[LLMManager] initializeStoredProviders: Retrieved settings:', {
                hasSettings: !!settings,
                hasProviders: !!settings?.providers,
                providerCount: settings?.providers ? Object.keys(settings.providers).length : 0,
                providers: settings?.providers ? Object.keys(settings.providers) : [],
                settingsVersion: settings?.version
            });
            
            // Only initialize providers that have valid configurations
            if (settings?.providers) {
                for (const [type, config] of Object.entries(settings.providers)) {
                    // Skip providers that aren't enabled or don't have required settings
                    if (!config.enabled) {
                        console.log(`[LLMManager] Skipping disabled provider: ${type}`);
                        continue;
                    }

                    // Validate provider configuration
                    const isValid = await this.validateProviderConfig(type, config);
                    if (!isValid) {
                        console.log(`[LLMManager] Skipping provider ${type} due to invalid configuration`);
                        continue;
                    }

                    try {
                        console.log('[LLMManager] Initializing provider:', {
                            type,
                            name: config.name,
                            enabled: config.enabled,
                            llmName: config.llmName
                        });
                        await this.initializeProviders([config as LLMSettings]);
                    } catch (error) {
                        console.error('[LLMManager] Failed to initialize provider:', {
                            type,
                            error: error instanceof Error ? error.message : 'Unknown error'
                        });
                    }
                }
            }

            this._modelState = 'ready';
            this.onStateChange.emit('ready');
            console.log('[LLMManager] Provider initialization complete');
        } catch (error) {
            console.error('[LLMManager] Provider initialization failed:', error);
            this.handleError(error instanceof Error ? error : new Error('Failed to initialize providers'));
            throw error;
        }
    }

    /**
     * Validate provider configuration
     */
    private async validateProviderConfig(type: string, config: any): Promise<boolean> {
        if (!this.isValidProviderType(type)) return false;
        
        try {
            switch (type) {
                case 'anthropic':
                    return !!config.apiKey;
                case 'openai':
                    return !!config.apiKey;
                case 'huggingface':
                    return !!config.apiKey && !!config.endpoint;
                case 'cloud':
                    return !!config.apiKey && !!config.endpoint;
                case 'local':
                    return !!config.modelPath;
                default:
                    return false;
            }
        } catch (error) {
            console.error(`[LLMManager] Error validating ${type} config:`, error);
            return false;
        }
    }

    /**
     * Initialize providers with given configurations
     */
    private async initializeProviders(configs: LLMSettings[]): Promise<void> {
        try {
            for (const config of configs) {
                if (!this.isValidProviderType(config.type)) {
                    console.warn(`[LLMManager] Skipping invalid provider type: ${config.type}`);
                    continue;
                }

                let provider: LLMProviderModel;
                const settings = await this.settingsManager.getProviderConfig(config.type) || config;

                try {
                    switch (config.type) {
                        case 'anthropic':
                            provider = new AnthropicProviderModel(settings, this.settingsManager);
                            break;
                        case 'openai':
                            provider = new OpenAIProviderModel(settings, this.settingsManager);
                            break;
                        case 'huggingface':
                            provider = new HuggingFaceProviderModel(settings, this.settingsManager);
                            break;
                        case 'cloud':
                            provider = new CloudProviderModel(settings, this.settingsManager);
                            break;
                        case 'local':
                            provider = new LocalProviderModel(settings, this.settingsManager);
                            break;
                        default:
                            throw new Error(`Unknown provider type: ${config.type}`);
                    }

                    // Initialize provider
                    await provider.initialize();
                    
                    // Store provider instance
                    this.providers.set(config.type, provider);

                    // Subscribe to provider events
                    provider.onStateChange.listen((state: LLMProviderState) => {
                        console.log(`[LLMManager] Provider ${config.type} state changed:`, state);
                    });

                    provider.onError.listen((error: Error) => {
                        console.error(`[LLMManager] Provider ${config.type} error:`, error);
                        this.handleError(error);
                    });

                    console.log(`[LLMManager] Provider ${config.type} initialized successfully`);
                } catch (error) {
                    console.error(`[LLMManager] Failed to initialize provider ${config.type}:`, error);
                    this.handleError(error instanceof Error ? error : new Error(`Failed to initialize provider ${config.type}`));
                }
            }
        } catch (error) {
            console.error('[LLMManager] Provider initialization failed:', error);
            this.handleError(error instanceof Error ? error : new Error('Provider initialization failed'));
        }
    }

    /**
     * Validates if a given string is a valid provider type
     * 
     * Checks against the known provider types:
     * - anthropic
     * - openai
     * - huggingface
     * - cloud
     * - local
     * 
     * @param type - String to validate as provider type
     * @returns True if valid provider type, false otherwise
     * @private
     */
    private isValidProviderType(type: string): type is LLMSettings['type'] {
        return ['anthropic', 'openai', 'huggingface', 'cloud', 'local'].includes(type);
    }

    /**
     * Initializes the Claude service with settings
     */
    private async initializeClaudeService(config: LLMSettings): Promise<void> {
        console.log('[LLMManager] Starting Claude service initialization:', {
            settings: {
                type: config.type,
                name: config.name,
                llmName: config.llmName
            },
            step: 'start'
        });

        if (config.type !== 'anthropic') {
            const error = new Error('Invalid settings type for Claude service');
            console.error('[LLMManager] Claude initialization failed:', {
                error,
                expectedType: 'anthropic',
                actualType: config.type,
                step: 'type-check'
            });
            throw error;
        }

        try {
            // Initialize Claude service with owner's person ID
            console.log('[LLMManager] Creating Claude service:', {
                ownerId: this.ownerPersonId,
                step: 'service-creation'
            });

            this.claudeService = new ClaudeService(
                config,
                this.channelManager,
                this.ownerPersonId
            );

            console.log('[LLMManager] Claude service initialized successfully:', {
                step: 'complete'
            });
        } catch (error) {
            console.error('[LLMManager] Claude service initialization failed:', {
                error,
                errorMessage: error instanceof Error ? error.message : 'Unknown error',
                errorStack: error instanceof Error ? error.stack : undefined,
                step: 'error'
            });
            throw error;
        }
    }

    /**
     * Gets the Claude service instance
     * 
     * @returns Initialized Claude service
     * @throws Error if service is not initialized
     */
    public getClaudeService(): ClaudeService {
        if (!this.claudeService) {
            throw new Error('Claude service not initialized');
        }
        return this.claudeService;
    }

    /**
     * Gets metadata for a specific provider
     * 
     * Returns display information and capabilities for
     * the specified provider.
     * 
     * @param providerId - ID of the provider
     * @returns Provider metadata including display name and capabilities
     */
    public async getProviderMetadata(providerId: string): Promise<{
        displayName: string;
        capabilities: string[];
    }> {
        // Map provider IDs to their display names and capabilities
        const providerInfo: Record<string, {displayName: string; capabilities: string[]}> = {
            'anthropic': {
                displayName: 'Claude',
                capabilities: ['chat', 'completion']
            },
            'openai': {
                displayName: 'OpenAI',
                capabilities: ['chat', 'completion']
            },
            'cloud': {
                displayName: 'Cloud AI',
                capabilities: ['chat', 'completion']
            },
            'huggingface': {
                displayName: 'HuggingFace AI',
                capabilities: ['chat', 'completion']
            },
            'local': {
                displayName: 'Local AI',
                capabilities: ['chat', 'completion']
            }
        };

        return providerInfo[providerId] || {
            displayName: providerId,
            capabilities: ['chat']
        };
    }

    /**
     * Updates provider settings
     * 
     * This method:
     * - Validates new settings
     * - Merges with existing settings
     * - Updates provider configuration
     * - Reinitializes services if needed
     * 
     * @param providerId - ID of the provider to update
     * @param settings - New settings to apply
     * @throws Error if update fails
     */
    public async updateProviderSettings(providerId: LLMSettings['type'], settings: Partial<LLMSettings>): Promise<void> {
        console.log('[LLMManager] Updating provider settings:', providerId);
        
        try {
            // Get current settings
            const currentSettings = await this.settingsManager.getProviderConfig(providerId);
            if (!currentSettings) {
                throw new Error(`No settings found for provider ${providerId}`);
            }

            // Create updated settings
            const updatedSettings: LLMSettings = {
                ...currentSettings,
                ...settings,
                lastUpdated: Date.now()
            };

            // Validate settings
            const provider = this.providers.get(providerId);
            if (provider && !await provider.validateConfig(updatedSettings)) {
                throw new Error('Invalid provider settings');
            }

            // Store updated settings
            await this.settingsManager.storeProviderConfig(providerId, updatedSettings);

            // Update provider if it exists
            if (provider) {
                await provider.updateConfig(updatedSettings);
            }

            console.log('[LLMManager] Provider settings updated successfully');
        } catch (error) {
            console.error('[LLMManager] Failed to update provider settings:', error);
            throw error;
        }
    }

    /**
     * Creates a complete LLM contact with identity and topic
     * 
     * This method handles the complete flow of:
     * 1. Creating/retrieving the LLM identity with proper email format
     * 2. Setting up the contact profile and someone objects
     * 3. Creating a dedicated chat topic
     * 4. Configuring all necessary metadata
     * 
     * @param config - The LLM configuration
     * @returns The created person ID and topic ID
     */
    private async createLLMContact(config: LLMSettings): Promise<{
        personId: SHA256IdHash<Person>;
        topicId: string;
    }> {
        console.log('[LLMManager] Creating LLM contact:', {
            type: config.type,
            llmName: config.llmName,
            name: config.name
        });

        try {
            // Use model name for identity creation
            const email = this.constructLLMEmail(config.llmName, config.type);
            const personId = await this.createLLMIdentity(config.llmName, email);
            console.log('[LLMManager] Created/retrieved identity:', personId);

            // 3. Create LLM metadata
            const metadata: LLM = {
                $type$: 'LLM',
                $version$: 1,
                id: personId,
                name: config.name,
                architecture: config.type === 'anthropic' ? 'claude' : 'transformer',
                modelType: config.type,
                llmName: config.llmName || config.name,
                personId,
                apiKeyOwner: config.email,
                capabilities: config.capabilities || [],
                temperature: config.temperature || 0.7,
                maxTokens: config.maxTokens || 2048,
                parameters: 0,
                contextLength: 0,
                quantization: 'int8', // Default quantization
                createdAt: new Date().toISOString(),
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: 0,
                deleted: false,
                backend: config.type === 'anthropic' ? undefined : 'mlx'
            };

            // 4. Store the LLM metadata
            console.log('[LLMManager] Storing LLM metadata');
            await this.storeModelData(metadata);

            // 5. Create the topic
            console.log('[LLMManager] Creating model topic');
            const topic = await this.topicModel.createOneToOneTopic(
                this.ownerPersonId,
                personId,
                this.ownerPersonId
            );

            // 6. Configure as AI topic with metadata
            const aiTopic = {
                ...topic,
                type: 'ai-assistant' as const,
                capabilities: metadata.capabilities,
                summary: {
                    config: {
                        enabled: true,
                        maxTokens: metadata.maxTokens || 4096,
                        temperature: metadata.temperature || 0.7
                    }
                },
                metadata: metadata
            };

            // 7. Store configured topic
            const storedTopic = await storeVersionedObject(aiTopic);
            await this.channelManager.postToChannel(topic.id, storedTopic.obj);

            // 8. Create journal entry
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                name: `llm-contact-created-${Date.now()}`,
                timestamp: Date.now(),
                type: 'llm-contact-created',
                data: {
                    personId,
                    topicId: topic.id,
                    provider: config.type,
                    llmName: config.llmName || config.name,
                    name: config.name,
                    capabilities: config.capabilities
                }
            };

            const storedEntry = await storeVersionedObject(journalEntry);
            await this.channelManager.postToChannel('journal', storedEntry.obj);

            console.log('[LLMManager] LLM contact creation complete:', {
                personId,
                topicId: topic.id,
                llmName: config.llmName || config.name
            });

            return {
                personId,
                topicId: topic.id
            };
        } catch (error) {
            console.error('[LLMManager] Failed to create LLM contact:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                type: config.type,
                llmName: config.llmName || config.name
            });
            throw error instanceof Error 
                ? error 
                : new Error(`Failed to create LLM contact: ${error}`);
        }
    }

    /**
     * Enable or disable a provider
     * 
     * This method:
     * 1. Updates provider settings while preserving existing configuration
     * 2. Initializes the provider if enabling
     * 3. Sets up AI components (contact, topics) if enabling
     * 4. Cleans up if disabling
     * 
     * @param providerId - ID of the provider to enable/disable
     * @param enabled - Whether to enable or disable
     * @throws Error if operation fails
     */
    public async enableProvider(providerId: string, enabled: boolean): Promise<void> {
        console.log('[LLMManager] enableProvider:', {
            providerId,
            enabled,
            currentState: this._modelState
        });

        if (this._modelState !== 'ready') {
            throw new Error('LLMManager not ready');
        }

        try {
            // First validate the provider's configuration
            const provider = this.providers.get(providerId);
            if (!provider) {
                throw new Error(`Provider ${providerId} not found`);
            }

            const config = await provider.getConfig();
            if (!config) {
                throw new Error(`No configuration found for provider ${providerId}`);
            }

            const validation = await provider.validateConfig();
            if (!validation) {
                throw new Error(`Invalid configuration for provider ${providerId}`);
            }

            if (enabled) {
                console.log('[LLMManager] Initializing enabled provider:', providerId);

                // Create contact and topic
                const { personId, topicId } = await this.createLLMContact(config);
                console.log('[LLMManager] Created contact and topic:', { personId, topicId });

                // Initialize the provider
                await provider.initialize();
                
                // If it's Anthropic, initialize Claude service
                if (providerId === 'anthropic') {
                    await this.initializeClaudeService(config);
                }
            } else {
                // Handle provider disabling
                await provider.shutdown();
                if (providerId === 'anthropic') {
                    this.claudeService = null;
                }
            }

            // Update provider state
            await provider.setEnabled(enabled);
            
        } catch (error) {
            console.error('[LLMManager] Failed to enable/disable provider:', {
                providerId,
                enabled,
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined
            });
            throw error;
        }
    }

    /**
     * Clears the singleton instance
     * 
     * This method ensures proper cleanup of resources when
     * the manager is no longer needed.
     */
    public static clearInstance(): void {
        if (this.instance) {
            this.instance.shutdown().catch(err => {
                console.error('[LLMManager] Error during shutdown:', err);
            });
        }
        this.instance = null;
    }

    /**
     * Initializes default providers if none exist
     * 
     * Creates default settings for all supported provider types:
     * - Anthropic (Claude)
     * - OpenAI
     * - HuggingFace
     * - Cloud
     * - Local
     * 
     * Also initializes AI summary configuration with default values:
     * - maxTokens: 4096
     * - temperature: 0.7
     * - topP: 1
     * - frequencyPenalty: 0
     * - presencePenalty: 0
     * 
     * @returns Array of default provider settings
     */
    public async initializeDefaultProviders(): Promise<LLMSettings[]> {
        console.log('[LLMManager] Initializing default providers');
        const registry = ProviderRegistry.getInstance();
        const defaultConfigs = registry.getOrderedDefaultSettings();
        console.log('[LLMManager] Created default configs:', defaultConfigs.map(s => s.type));

        // Store settings in the settings manager
        const providerSettings = {
            providers: Object.fromEntries(defaultConfigs.map(config => [config.type, config])),
            summaryConfig: {
                enabled: false,
                maxLength: 500,
                version: 1
            },
            version: 1
        };
        console.log('[LLMManager] Storing provider settings:', providerSettings);
        await this.settingsManager.setValue('llm', providerSettings);

        return defaultConfigs;
    }

    /**
     * Ensures a profile and someone object exist for a given personId
     * @param personId The person ID to ensure objects for
     * @param name The display name for the identity
     * @returns The profile and someone objects
     * @private
     */
    private async ensureProfileAndSomeone(
        personId: SHA256IdHash<Person>,
        name: string
    ): Promise<{ profile: ProfileModel; someone: SomeoneModel }> {
        console.log('[LLMManager] Creating or finding identity for:', personId);
        
        try {
            // Attempt to create someone first - this is idempotent
            console.log('[LLMManager] Creating someone with shallow identity...');
            const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(personId);
            console.log('[LLMManager] Created/found someone with ID:', someoneId);

            // Get someone object
            console.log('[LLMManager] Getting someone object...');
            const someone = await this.leuteModel.getSomeone(personId);
            console.log('[LLMManager] Retrieved someone:', someone?.idHash);

            if (!someone) {
                throw new Error('Failed to create/get someone object');
            }

            // Create profile if it doesn't exist
            console.log('[LLMManager] Getting/creating profile...');
            const profile = await this.leuteModel.createProfileForPerson(personId, personId);
            console.log('[LLMManager] Retrieved profile:', profile?.idHash);

            if (!profile) {
                throw new Error('Failed to create/get profile');
            }

            // Set profile name and status
            await profile.setStatus(name, 'lama.ai-assistant');
            
            // Create journal entry for profile update
            const profileUpdateEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                name: `profile-updated-${Date.now()}`,
                timestamp: Date.now(),
                type: 'profile-updated',
                data: {
                    profileId: profile.idHash,
                    name,
                    status: 'lama.ai-assistant'
                }
            };

            // Store and post journal entry
            const storedEntry = await storeVersionedObject(profileUpdateEntry);
            await this.channelManager.postToChannel('journal', storedEntry.obj);

            return { profile, someone };
        } catch (error) {
            console.error('[LLMManager] Error in ensureProfileAndSomeone:', error);
            throw error;
        }
    }

    private redactConfig(config: Partial<LLMSettings>): Partial<LLMSettings> {
        return {
            ...config,
            apiKey: config.apiKey ? '[REDACTED]' : undefined,
            email: config.email ? '[REDACTED]' : undefined
        };
    }

    /**
     * Gets the current model instance
     * @returns The current model instance
     * @throws Error if no model is configured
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
            this.ownerPersonId as unknown as SHA256IdHash<Profile>, // Type cast since we know this is valid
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
            // List available models
            const models = await this.listLLMs();
            if (!models.length) {
                console.log('[LLMManager] No models available for auto-loading');
                return;
            }

            // Find the most recently used model
            const lastUsedModel = models.reduce((best: LLM | null, current: LLM) => {
                if (!best) return current;
                const bestTime = new Date(best.lastUsed).getTime();
                const currentTime = new Date(current.lastUsed).getTime();
                return currentTime > bestTime ? current : best;
            }, null);

            if (lastUsedModel) {
                console.log('[LLMManager] Auto-loading model:', lastUsedModel.name);
                await this.initializeModel(lastUsedModel);
            }
        } catch (error) {
            console.warn('[LLMManager] Auto-load failed:', error);
            throw error;
        }
    }

    /**
     * Get model status information
     */
    public async getModelStatus(): Promise<{
        state: 'loading' | 'ready' | 'error';
        isInitialized: boolean;
        metalEnabled: boolean;
        metalReason?: string;
    }> {
        try {
            const model = await this.getModel();
            const status = await model.getModelStatus();
            return {
                state: status.state === 'offline' ? 'error' : status.state,
                isInitialized: status.isInitialized,
                metalEnabled: status.metalEnabled,
                metalReason: status.metalReason
            };
        } catch (error) {
            return {
                state: 'error',
                isInitialized: false,
                metalEnabled: false,
                metalReason: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get the current model configuration
     */
    public getCurrentModel(): LLM | null {
        return this._currentModel || null;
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
            await storeVersionedObject(metadata);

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

    // Update the provider config creation to use name instead of modelName
    private getDefaultProviderConfig(type: LLMSettings['type'], modelPath: string): LLMSettings {
        return {
            $type$: 'LLMSettings',
            $version$: 1,
            type,
            name: 'local',
            llmName: 'local',
            modelPath,
            lastUpdated: Date.now(),
            enabled: false,
            temperature: 0.7,
            maxTokens: 2048,
            capabilities: ['chat', 'completion']
        };
    }

    /**
     * Initializes a model with the given metadata
     */
    private async initializeModel(metadata: LLM): Promise<void> {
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

            // Initialize model implementation
            const modelImpl = await this.getModelImplementation(metadata);
            await modelImpl.initialize();

            // Store metadata in versioned object
            await storeVersionedObject(metadata);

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
        } catch (error) {
            console.error('[LLMManager] Failed to initialize model:', error);
            throw error;
        }
    }

    /**
     * Gets the model implementation for a given metadata configuration
     */
    private async getModelImplementation(metadata: LLM): Promise<LLMProvider> {
        // Implementation details...
        throw new Error('Not implemented');
    }
} 