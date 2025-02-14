import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash, type VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import { iterateObjects } from '@refinio/one.core/lib/util/iterate-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLM } from '../../recipes/llm';
import { LLMRecipe } from '../../recipes/llm';
import type { 
    LLMProviderConfig, 
    AnthropicSettings, 
    AnthropicProviderConfig,
    OpenAISettings,
    OpenAIProviderConfig,
    HuggingFaceSettings,
    HuggingFaceProviderConfig,
    CloudLLMSettings,
    CloudProviderConfig,
    LocalLLMSettings,
    LocalProviderConfig
} from '../../recipes/llm-types';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { Asset } from 'expo-asset';
import * as Buffer from '@refinio/one.core/lib/system/expo/buffer';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { LamaOneModel } from './LamaOneModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { ModelInfo } from './types';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import { convertIdentityToProfile } from '@refinio/one.models/lib/misc/IdentityExchange';
import { APP_CONFIG } from '../../config/app';
import type { ModelBackend } from '../../types/llm';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { PersonName } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { ClaudeService } from '@src/services/ClaudeService';
import type { OneObjectTypeNames, OneVersionedObjectInterfaces } from '@refinio/one.core/lib/recipes';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import type { SettingsManager } from '../../settings';
import { getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects';
import { SettingKeys } from '@src/settings/keys';
import { LLMSettingsModel } from './LLMSettingsModel';
import type { LLMProviderModel } from './LLMProviderModel';
import type { Settings } from '@src/settings/types';
import type { AISummaryConfig } from '@src/types/ai';
import type { LLMCapability, BaseLLMSettings } from '@src/recipes/llm-types';
import { AIAssistantModel } from '@src/models/ai/AIAssistantModel';
import { ProviderRegistry } from '@src/models/ai/providers/config';

/**
 * LLM Manager - Core class for managing Language Learning Models (LLMs)
 * 
 * This class handles:
 * - Model lifecycle management (initialization, loading, unloading)
 * - Provider configuration and settings
 * - Model identity and profile management
 * - Storage and versioning of model metadata
 * - Integration with the journal system for logging model events
 * - Communication with various LLM providers (Anthropic, OpenAI, etc.)
 */

/**
 * Known model definition with validation info
 * Used to validate and verify model files during import
 */
export interface KnownModelDefinition {
    /** Unique model identifier */
    id: string;
    /** Human-readable model name */
    name: string;
    /** Model architecture (e.g., 'llama', 'qwen') */
    architecture: string;
    /** Expected file size in bytes for validation */
    size: number;
    /** Expected SHA256 hash for integrity verification */
    hash?: string;
    /** Download URL for model weights */
    url: string;
    /** Number of model parameters */
    parameters: number;
    /** Maximum context length in tokens */
    contextLength: number;
    /** Recommended number of threads for optimal performance */
    threads: number;
    /** Quantization method used (e.g., 'int8', 'q4_k_m') */
    quantization?: string;
}

/**
 * Pre-defined known models that can be downloaded and validated
 * These models are verified to work with our system and come with
 * pre-configured settings for optimal performance
 */
const KNOWN_MODELS: LLM[] = [
    {
        $type$: 'LLM',
        $version$: 1,
        name: 'TinyLlama 1.1B (CoreML)',  // Used for ID calculation
        filename: 'tinyllama-1.1b-chat-v1.0.mlpackage',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: 1_017_611_264, // ~1GB
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>, // Will be set during initialization
        architecture: 'llama',
        parameters: 1_100_000_000,
        contextLength: 2048,
        threads: 4,
        quantization: 'int8',
        backend: 'coreml',
        localModel: {
            path: '',
            loaded: false,
            backend: 'coreml'
        }
    },
    {
        $type$: 'LLM',
        $version$: 1,
        name: 'TinyLlama 1.1B',  // Used for ID calculation
        filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: 1_017_611_264, // ~1GB
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>, // Will be set during initialization
        architecture: 'llama',
        parameters: 1_100_000_000,
        contextLength: 2048,
        threads: 4,
        quantization: 'q4_k_m',
        backend: 'llama',
        localModel: {
            path: '',
            loaded: false,
            backend: 'llama'
        }
    }
];

/**
 * Event emitted when a new model is imported into the system
 * Used to notify UI and other components about model availability
 */
export interface ModelImportedEvent {
    /** Name of the imported model file */
    filename: string;
    /** Complete model metadata */
    metadata: LLM;
}

/**
 * Event emitted when model loading state changes
 * Used to track and display model initialization progress
 */
export interface ModelLoadingEvent {
    /** Unique model identifier */
    modelId: string;
    /** Current loading state */
    state: 'loading' | 'ready' | 'error';
    /** Error message if loading failed */
    error?: string;
}

/**
 * Metadata about a model's technical specifications
 * Used for model initialization and resource allocation
 */
interface ModelMetadata {
    /** Model architecture type */
    architecture: string;
    /** Maximum context length in tokens */
    contextLength: number;
    /** Number of model parameters */
    parameters: number;
    /** Quantization method used */
    quantization: string;
    /** Recommended thread count */
    threads: number;
    /** Backend used for model execution */
    backend: ModelBackend;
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
    private _isInitialized = false;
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
     * This ensures only one instance exists at a time and handles
     * cleanup of previous instances if the owner changes.
     * 
     * @param ownerPersonId - ID of the app owner
     * @param channelManager - Manager for communication channels
     * @param leuteModel - Model for user identities
     * @param topicModel - Model for chat topics
     * @param settingsManager - Manager for app settings
     * @returns The singleton LLM manager instance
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
            // Wait for channel manager to be initialized before initializing providers
            await new Promise<void>((resolve) => {
                // Listen for channel updates
                const unsubscribe = this.channelManager.onUpdated(() => {
                    this.channelManager.channels({}).then(channels => {
                        if (channels.length >= 0) {
                            unsubscribe();
                            resolve();
                        }
                    }).catch(() => {
                        // Ignore error and continue waiting for event
                    });
                });

                // Try immediately in case already ready
                this.channelManager.channels({}).then(channels => {
                    if (channels.length >= 0) {
                        unsubscribe();
                        resolve();
                    }
                }).catch(() => {
                    // Ignore error and wait for event
                });

                // Handle shutdown
                if (this._isShuttingDown) {
                    unsubscribe();
                    throw new Error('Shutdown requested');
                }
            });

            // Ensure journal channel exists and is owned by the owner
            try {
                const channels = await this.channelManager.channels({});
                const journalChannel = channels.find(c => c.id === 'journal');
                
                if (!journalChannel) {
                    console.log('[LLMManager] Creating journal channel');
                    await this.channelManager.createChannel('journal', this.ownerPersonId);
                    console.log('[LLMManager] Journal channel created');
                } else if (journalChannel.owner !== this.ownerPersonId) {
                    console.log('[LLMManager] Journal channel exists but has wrong owner');
                    throw new Error('Journal channel exists but has wrong owner - please contact support');
                }
            } catch (error) {
                console.error('[LLMManager] Failed to setup journal channel:', error);
                throw error;
            }

            // Initialize stored providers
            await this.initializeStoredProviders().catch(error => {
                // Log but don't fail initialization for provider errors
                console.warn('[LLMManager] Provider initialization failed:', error);
            });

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
        fileInfo: { size: number };
    }): Promise<LLM> {
        const { sourcePath, targetPath, metadata, fileInfo } = params;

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
                type: 'LLM',
                name: metadata.name || 'Unknown Model',
                timestamp: Date.now()
            });

            // Check if model already exists and get personId
            const existingModels = await this.listModels();
            const existingModel = existingModels.find(m => m.name === metadata.name);
            const personId = existingModel ? existingModel.personId : 
                            await this.createLLMIdentity(metadata.name || 'Unknown Model');

            // Create complete metadata
            const completeMetadata: LLM = {
                $type$: 'LLM',
                $version$: 1,
                name: metadata.name || 'Unknown Model',  // Used for ID calculation
                filename: metadata.filename || sourcePath.split('/').pop() || 'Unknown',
                modelType: metadata.modelType || 'local',
                deleted: false,
                createdAt: new Date().toISOString(),
                size: fileInfo.size,
                capabilities: metadata.capabilities || ['chat', 'inference'],
                lastInitialized: Date.now(),
                lastUsed: new Date().toISOString(),
                usageCount: 0,
                personId: personId,
                architecture: metadata.architecture || ggufInfo.architecture || 'unknown',
                parameters: metadata.parameters || ggufInfo.parameters || 0,
                contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
                threads: metadata.threads || 4,
                quantization: metadata.quantization || ggufInfo.quantization || 'unknown',
                backend: metadata.backend || ggufInfo.backend || 'mlx',
                localModel: {
                    path: targetPath,
                    loaded: false,
                    backend: metadata.backend || ggufInfo.backend || 'mlx'
                }
            };

            // Store metadata
            const result = await storeVersionedObject(completeMetadata);

            // Create journal entry
            const journalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                timestamp: Date.now(),
                type: 'llm-model-imported',
                data: {
                    modelName: completeMetadata.name,
                    modelType: completeMetadata.modelType,
                    architecture: completeMetadata.architecture,
                    capabilities: completeMetadata.capabilities,
                    parameters: completeMetadata.parameters
                }
            };
            await this.channelManager.postToChannel('journal', journalEntry);

            // Create model topic
            await this.createModelTopic(completeMetadata);

            // Emit events
            this.onModelImported.emit(completeMetadata);
            this.onModelsUpdated.emit();

            return completeMetadata;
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
                knownModel = KNOWN_MODELS.find(m => m.name === knownModelId);
                if (!knownModel) {
                    throw new Error(`Unknown model: ${knownModelId}`);
                }
                if (!knownModel.localModel?.path || knownModel.localModel.path !== url) {
                    throw new Error(`URL mismatch: expected ${knownModel.localModel?.path || 'unknown'}, got ${url}`);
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

            // Determine filename and path
            const filename = knownModel?.filename || url.split('/').pop();
            if (!filename) {
                throw new Error('Could not determine filename from URL');
            }
            const destPath = `${modelDir}/${filename}`;

            // Import using core method
            const result = await this.importModelCore({
                sourcePath: tempPath,
                targetPath: destPath,
                metadata: knownModel || {
                    name: filename.replace(/\.gguf$/, ''),
                    filename
                },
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
                    name: metadata.name,
                    modelType: metadata.modelType
                }
            });

            // Extract metadata from filename if not provided
            if (!metadata.name || !metadata.modelType) {
                console.log('[LLMManager] Extracting metadata from filename');
                const extractedMetadata = this.extractMetadataFromFilename(fileUri.split('/').pop() || '');
                console.log('[LLMManager] Extracted metadata:', extractedMetadata);
                metadata = { ...metadata, ...extractedMetadata };
            }

            // Validate metadata has required fields
            if (!metadata.name || !metadata.modelType) {
                throw new Error('Invalid model metadata: missing required fields');
            }

            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('File not found or size unknown');
            }

            // Create models directory if it doesn't exist
            const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

            // Determine target path
            const filename = fileUri.split('/').pop() || 'Unknown';
            const targetPath = `${modelDir}/${filename}`;

            // Import using core method
            await this.importModelCore({
                sourcePath: fileUri,
                targetPath,
                metadata,
                fileInfo
            });
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Imports a model from an asset
     * 
     * This method:
     * - Downloads and validates the asset
     * - Extracts model information
     * - Creates model metadata and identity
     * 
     * @param assetId - ID of the asset to import
     * @param metadata - Partial metadata to use for the model
     * @returns The imported model's metadata
     * @throws Error if import fails
     */
    async importFromAsset(assetId: number, metadata: Partial<LLM>): Promise<LLM> {
        try {
            console.log('[LLMManager] Starting model import from asset:', assetId);

            // Download asset
            const asset = await Asset.fromModule(assetId);
            await asset.downloadAsync();
            if (!asset.localUri) {
                throw new Error('Failed to download asset');
            }

            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(asset.localUri, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('Asset file not found or size unknown');
            }

            // Create models directory if it doesn't exist
            const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
            await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

            // Determine filename and path
            const filename = metadata.filename || 'model.gguf';
            const targetPath = `${modelDir}/${filename}`;

            // Import using core method
            return await this.importModelCore({
                sourcePath: asset.localUri,
                targetPath,
                metadata: {
                    ...metadata,
                    name: metadata.name || filename.replace(/\.gguf$/, '')
                },
                fileInfo
            });
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
    }

    /**
     * Gets the file path for a model by its version hash
     * 
     * @param versionHash - Version hash of the model
     * @returns Absolute path to the model file
     * @throws Error if model not found
     */
    async getModelPath(versionHash: string): Promise<string> {
        const modelDir = `${await getStorageDir('private')}/models`;
        const model = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
        if (!model?.obj.filename) {
            throw new Error('Model not found or filename missing');
        }
        return `${modelDir}/${model.obj.filename}`;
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
     * Lists all models owned by the current user
     * 
     * @returns Array of model metadata objects
     */
    async listModels(): Promise<LLM[]> {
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
     * Deletes a model and its associated resources
     * 
     * This method:
     * - Marks the model as deleted in metadata
     * - Removes the model file from storage
     * - Updates the model list
     * 
     * @param modelId - ID of the model to delete
     */
    async deleteModel(modelId: string): Promise<void> {
        const model = await this.findModel(modelId);
        if (!model) return;

        model.deleted = true;
        await this.storeModel(model);

        if (model.localModel?.path) {
            try {
                await FileSystem.deleteAsync(model.localModel.path);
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
    getKnownModels(): LLM[] {
        return KNOWN_MODELS;
    }

    /**
     * Finds a known model by its ID
     * 
     * @param id - ID of the known model to find
     * @returns Model definition if found, undefined otherwise
     */
    findKnownModel(id: string): LLM | undefined {
        return KNOWN_MODELS.find(m => m.name === id);
    }

    /**
     * Validates model metadata against known models
     * 
     * Checks:
     * - File size matches expected size
     * - Architecture matches expected type
     * - Parameter count matches specification
     * 
     * @param metadata - Model metadata to validate
     * @returns Validation result with any issues found
     */
    validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLM; issues: string[] } {
        const issues: string[] = [];
        
        // Find matching known model
        const knownModel = KNOWN_MODELS.find(m => 
            m.filename === metadata.data.filename ||
            m.name === metadata.data.name
        );
        
        if (!knownModel) {
            return { valid: false, issues: ['Unknown model'] };
        }

        // Validate size
        if (metadata.data.size !== knownModel.size) {
            issues.push(`Size mismatch: expected ${knownModel.size}, got ${metadata.data.size}`);
        }

        // Validate architecture
        if (metadata.data.architecture !== knownModel.architecture) {
            issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.data.architecture}`);
        }

        // Validate parameters
        if (metadata.data.parameters !== knownModel.parameters) {
            issues.push(`Parameters mismatch: expected ${knownModel.parameters}, got ${metadata.data.parameters}`);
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
    private async readGGUFHeader(filePath: string): Promise<ModelMetadata> {
        // Use LamaOneModel instead
        const model = new LamaOneModel(filePath);
        try {
            await model.initialize(); // Wait for initialization
            const info = await model.getModelInfo();
            const backend = info.backend as ModelBackend;
            return {
                architecture: 'llama',  // Default for now
                contextLength: 2048,    // Default for now
                parameters: info.size,
                quantization: backend === 'mlx' ? 'int8' : 'unknown',
                threads: 4,            // Default thread count
                backend: backend || 'mlx'         // Default backend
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
     * - Ensures proper file location
     * - Stores metadata in versioned storage
     * - Updates model list
     * 
     * @param model - Model metadata to store
     * @returns Version hash of stored model
     * @private
     */
    private async storeModel(model: LLM): Promise<string> {
        // Ensure $type$ is set
        model.$type$ = 'LLM';
        
        // Create models directory for weight files if it doesn't exist
        const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
        await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

        // If we have a local model file, ensure it's in the right place
        if (model.localModel?.path) {
            const targetPath = `${modelDir}/${model.filename}`;
            if (model.localModel.path !== targetPath) {
                // Move file if needed
                await FileSystem.moveAsync({
                    from: model.localModel.path,
                    to: targetPath
                });
                model.localModel.path = targetPath;
            }
        }
        
        // Store metadata in one.core's versioned object store
        const result = await storeVersionedObject(model);
        
        // Emit model update event
        this.onModelsUpdated.emit();

        return result.hash;
    }

    /**
     * Creates a one-to-one topic for communication with the model
     * 
     * This creates a dedicated chat channel for interacting with
     * the model through the messaging system.
     * 
     * @param metadata - Model metadata for topic creation
     * @private
     */
    private async createModelTopic(metadata: LLM): Promise<void> {
        const me = await this.leuteModel.me();
        const profile = await me.mainProfile();
        
        // Create topic
        await this.topicModel.createOneToOneTopic(
            this.ownerPersonId,
            metadata.personId,
            this.ownerPersonId  // Owner is the channel owner
        );
    }

    /**
     * Creates or finds an identity for an LLM
     * 
     * This method:
     * - Creates a new identity if none exists
     * - Sets up profile and contact information
     * - Configures communication channels
     * - Creates journal entries for tracking
     * 
     * @param name - Display name for the LLM
     * @param email - Optional email for the identity
     * @returns Person ID for the LLM identity
     * @throws Error if identity creation fails
     */
    public async createLLMIdentity(name: string, email?: string): Promise<SHA256IdHash<Person>> {
        try {
            // First try to create or get existing person
            console.log('[LLMManager] Creating or finding identity for:', { 
                name, 
                email,
                ownerPersonId: this.ownerPersonId 
            });
            
            let personId: SHA256IdHash<Person>;
            try {
                console.log('[LLMManager] Attempting to create person with:', { email: email || name });
                personId = await createPerson(email || name);
                console.log('[LLMManager] Person created successfully:', {
                    personId,
                    name,
                    email: email || name
                });
            } catch (err) {
                if (err instanceof Error && err.message.includes('Person already exists')) {
                    console.log('[LLMManager] Person already exists, retrieving ID from error:', {
                        message: err.message,
                        cause: err.cause
                    });
                    // This is actually a success case - createPerson returns the existing ID
                    // even when throwing this error. We can use this ID.
                    personId = err.cause as SHA256IdHash<Person>;
                    if (!personId) {
                        console.log('[LLMManager] ID not found in error cause, retrying creation...');
                        // If for some reason we don't have the ID in the error cause,
                        // try one more time to create which should return the existing ID
                        personId = await createPerson(email || name) as SHA256IdHash<Person>;
                    }
                    console.log('[LLMManager] Retrieved existing person ID:', {
                        personId,
                        name,
                        email: email || name
                    });
                } else {
                    console.error('[LLMManager] Unexpected error creating person:', {
                        error: err,
                        name,
                        email: email || name
                    });
                    throw err; // Only rethrow if it's not a "Person already exists" error
                }
            }

            // Now that we have a personId, try to find them in contacts first
            console.log('[LLMManager] Checking existing contacts for person:', personId);
            const allContacts = await this.leuteModel.others();
            console.log('[LLMManager] Found contacts:', {
                count: allContacts.length,
                contactIds: allContacts.map(c => c.idHash)
            });
            
            for (const contact of allContacts) {
                const identities = contact.identities();
                console.log('[LLMManager] Checking contact identities:', {
                    contactId: contact.idHash,
                    identities,
                    lookingFor: personId
                });
                if (identities && identities.includes(personId)) {
                    console.log('[LLMManager] Found existing identity in contacts:', {
                        contactId: contact.idHash,
                        personId
                    });
                    return personId;
                }
            }

            // If we get here, the person exists but isn't in contacts
            // Create profile and someone objects if needed
            try {
                console.log('[LLMManager] Person not found in contacts, creating profile and someone objects:', {
                    personId,
                    name
                });
                await this.ensureProfileAndSomeone(personId, name);
                console.log('[LLMManager] Successfully created profile and someone objects for:', {
                    personId,
                    name
                });
                return personId;
            } catch (profileErr) {
                console.log('[LLMManager] Error during profile/someone creation, checking contacts again...', {
                    error: profileErr,
                    personId
                });
                // One last check in contacts in case of race condition
                const updatedContacts = await this.leuteModel.others();
                for (const contact of updatedContacts) {
                    const identities = contact.identities();
                    if (identities && identities.includes(personId)) {
                        console.log('[LLMManager] Found identity in contacts after retry:', {
                            contactId: contact.idHash,
                            personId
                        });
                        return personId;
                    }
                }
                // Only throw if we really couldn't find or create the profile
                if (profileErr instanceof Error && !profileErr.message.includes('already exists')) {
                    console.error('[LLMManager] Failed to create profile/someone:', {
                        error: profileErr,
                        personId,
                        name
                    });
                    throw profileErr;
                }
                // If it's an "already exists" error, we can still use the personId
                console.log('[LLMManager] Profile already exists, using existing personId:', personId);
                return personId;
            }
        } catch (err) {
            // Only log and rethrow if it's not a "Person already exists" error
            if (err instanceof Error && !err.message.includes('Person already exists')) {
                console.error('[LLMManager] Error creating LLM identity:', {
                    error: err,
                    name,
                    email: email || name
                });
                throw err;
            }
            // For "Person already exists", just return the ID from the error cause
            console.log('[LLMManager] Using existing person ID from error:', (err as Error).cause);
            return (err as Error).cause as SHA256IdHash<Person>;
        }
    }

    /**
     * Ensures profile and someone objects exist for a person
     * 
     * This helper method:
     * - Creates or updates profile information
     * - Sets up contact relationships
     * - Configures communication permissions
     * - Creates journal entries for tracking
     * 
     * @param personId - ID of the person to ensure objects for
     * @param name - Display name to use
     * @returns The person ID
     * @throws Error if object creation fails
     * @private
     */
    private async ensureProfileAndSomeone(personId: SHA256IdHash<Person>, name: string): Promise<SHA256IdHash<Person>> {
        try {
            console.log('[LLMManager] Creating profile for:', { 
                name, 
                personId,
                ownerPersonId: this.ownerPersonId 
            });
            
            // Create profile for the AI assistant
            console.log('[LLMManager] Constructing profile model...');
            const profile = await ProfileModel.constructWithNewProfile(
                personId,
                this.ownerPersonId,  // Profile is owned by instance owner
                'default'
            );
            console.log('[LLMManager] Profile created:', {
                profileId: profile.idHash,
                personId: personId,
                ownerPersonId: this.ownerPersonId
            });

            // Create Someone object to represent the AI assistant
            console.log('[LLMManager] Creating someone object...');
            const someone = await SomeoneModel.constructWithNewSomeone(
                name,
                profile.idHash
            );
            console.log('[LLMManager] Someone created:', {
                someoneId: someone.idHash,
                name: name,
                profileId: profile.idHash
            });

            // Add as contact
            console.log('[LLMManager] Adding to contacts:', someone.idHash);
            await this.leuteModel.addSomeoneElse(someone.idHash);

            // Verify contact was added
            const contacts = await this.leuteModel.others();
            console.log('[LLMManager] Verifying contact addition:', {
                totalContacts: contacts.length,
                lookingFor: personId
            });
            
            const addedContact = contacts.find(contact => {
                const identities = contact.identities();
                return identities && identities.includes(personId);
            });

            if (!addedContact) {
                console.error('[LLMManager] Contact not found after addition:', {
                    personId,
                    someoneId: someone.idHash,
                    availableContacts: contacts.map(c => ({
                        id: c.idHash,
                        identities: c.identities()
                    }))
                });
                throw new Error('Contact not found after addition');
            }

            console.log('[LLMManager] Contact verified successfully:', {
                contactId: addedContact.idHash,
                personId
            });

            // Create journal entry for profile creation
            const profileJournalEntry: JournalEntry = {
                $type$: 'JournalEntry',
                $version$: 1,
                timestamp: Date.now(),
                type: 'ai-profile-created',
                data: {
                    personId,
                    profileId: profile.idHash,
                    someoneId: someone.idHash,
                    name,
                    type: 'llm-assistant'
                }
            };

            // Post journal entry
            console.log('[LLMManager] Creating journal entry:', profileJournalEntry);
            await this.channelManager.postToChannel('journal', profileJournalEntry);
            console.log('[LLMManager] Journal entry created successfully');

            return personId;
        } catch (err) {
            console.error('[LLMManager] Error in ensureProfileAndSomeone:', {
                error: err,
                personId,
                name
            });
            
            // Check if profile/contact already exists
            const others = await this.leuteModel.others();
            console.log('[LLMManager] Checking existing contacts after error:', {
                totalContacts: others.length,
                lookingFor: personId
            });
            
            for (const other of others) {
                const identities = other.identities();
                if (identities && identities.includes(personId)) {
                    console.log('[LLMManager] Found existing profile for person:', {
                        contactId: other.idHash,
                        personId
                    });
                    return personId;
                }
            }
            
            throw err;
        }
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
     * Imports a model from a file system info object
     * 
     * This method:
     * - Validates the file information
     * - Extracts model metadata
     * - Creates model identity
     * - Stores the model file
     * 
     * @param file - File system info object for the model
     * @throws Error if import fails
     */
    async importModel(file: FileSystem.FileInfo): Promise<void> {
        try {
            // Get model directory
            const modelDir = await getStorageDir(STORAGE.PRIVATE);
            const targetPath = `${modelDir}/models/${file.uri.split('/').pop()}`;

            // Get file info
            const fileInfo = await FileSystem.getInfoAsync(file.uri, { size: true });
            if (!fileInfo.exists || !('size' in fileInfo)) {
                throw new Error('File not found or size unknown');
            }

            // Create model instance to get info
            const model = new LamaOneModel(file.uri);
            await model.initialize();
            const modelInfo = await model.getModelInfo();

            // Import using core method
            await this.importModelCore({
                sourcePath: file.uri,
                targetPath,
                metadata: {
                    name: modelInfo.name || file.uri.split('/').pop() || 'Unknown Model',
                    modelType: 'local',
                    capabilities: modelInfo.capabilities || ['chat'],
                    backend: modelInfo.backend as ModelBackend
                },
                fileInfo
            });

            // Clean up
            await model.cleanup();
        } catch (error) {
            console.error('[LLMManager] Import failed:', error);
            throw error;
        }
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
     * Check if manager is initialized
     */
    public isInitialized(): boolean {
        return this._isInitialized;
    }

    /**
     * Initialize stored providers from versioned objects
     */
    public async initializeStoredProviders(): Promise<void> {
        if (this._isInitialized) return;
        
        this.initializationPromise = (async () => {
            try {
                this._modelState = 'initializing';
                this.onStateChange.emit('initializing');

                // Get stored provider configs
                const settings = await this.settingsManager.getValue('ai');
                const storedConfigs = settings?.providers;
                
                // Initialize with default settings if no stored configs
                if (!storedConfigs) {
                    const defaultConfigs = {
                        anthropic: {
                            $type$: 'LLMProviderConfig' as const,
                            $version$: 1,
                            name: 'anthropic',
                            type: 'anthropic' as const,
                            modelName: 'claude-3-sonnet',
                            enabled: false,
                            capabilities: ['chat', 'inference', 'tool_calling', 'code'] as LLMCapability[],
                            lastUpdated: Date.now(),
                            temperature: 0.7,
                            maxTokens: 4096,
                            settings: {
                                apiKey: 'default-key',
                                model: 'claude-3-sonnet',
                                temperature: 0.7,
                                maxTokens: 4096,
                                email: 'anthropic@ai.local'
                            } as const
                        } satisfies AnthropicProviderConfig,
                        openai: {
                            $type$: 'LLMProviderConfig' as const,
                            $version$: 1,
                            name: 'openai',
                            type: 'openai' as const,
                            modelName: 'gpt-4',
                            enabled: false,
                            capabilities: ['chat', 'inference', 'tool_calling', 'code'] as LLMCapability[],
                            lastUpdated: Date.now(),
                            temperature: 0.7,
                            maxTokens: 4096,
                            settings: {
                                apiKey: 'default-key',
                                model: 'gpt-4',
                                temperature: 0.7,
                                maxTokens: 4096
                            } as const
                        } satisfies OpenAIProviderConfig,
                        huggingface: {
                            $type$: 'LLMProviderConfig' as const,
                            $version$: 1,
                            name: 'huggingface',
                            type: 'huggingface' as const,
                            modelName: 'mistral-7b',
                            enabled: false,
                            capabilities: ['chat', 'inference'] as LLMCapability[],
                            lastUpdated: Date.now(),
                            temperature: 0.7,
                            maxTokens: 4096,
                            settings: {
                                apiKey: 'default-key',
                                endpoint: 'https://api-inference.huggingface.co/models/',
                                model: 'mistral-7b',
                                temperature: 0.7,
                                maxTokens: 4096
                            } as const
                        } satisfies HuggingFaceProviderConfig,
                        cloud: {
                            $type$: 'LLMProviderConfig' as const,
                            $version$: 1,
                            name: 'cloud',
                            type: 'cloud' as const,
                            modelName: 'cloud-default',
                            enabled: false,
                            capabilities: ['chat', 'inference'] as LLMCapability[],
                            lastUpdated: Date.now(),
                            temperature: 0.7,
                            maxTokens: 4096,
                            settings: {
                                apiKey: 'default-key',
                                endpoint: '',
                                model: 'cloud-default',
                                temperature: 0.7,
                                maxTokens: 4096
                            } as const
                        } satisfies CloudProviderConfig,
                        local: {
                            $type$: 'LLMProviderConfig' as const,
                            $version$: 1,
                            name: 'local',
                            type: 'local' as const,
                            modelName: 'local-default',
                            enabled: false,
                            capabilities: ['chat', 'inference'] as LLMCapability[],
                            lastUpdated: Date.now(),
                            temperature: 0.7,
                            maxTokens: 4096,
                            settings: {
                                modelPath: '',
                                modelName: 'local-default',
                                temperature: 0.7,
                                maxTokens: 4096
                            } as const
                        } satisfies LocalProviderConfig
                    } as const;

                    await this.settingsManager.setValue('ai', {
                        providers: defaultConfigs,
                        summaryConfig: settings?.summaryConfig || {
                            enabled: false,
                            maxTokens: 4096,
                            temperature: 0.7,
                            topP: 1,
                            frequencyPenalty: 0,
                            presencePenalty: 0
                        },
                        version: 1
                    });
                }

                // Initialize providers
                await this.initializeProviders(storedConfigs || {});

                this._isInitialized = true;
                this._modelState = 'ready';
                this.onStateChange.emit('ready');
            } catch (error) {
                this._modelState = 'error';
                this.onStateChange.emit('error');
                this.onError.emit(error instanceof Error ? error : new Error('Failed to initialize providers'));
                throw error;
            }
        })();

        return this.initializationPromise;
    }

    /**
     * Initialize providers with their configurations
     * @private
     */
    private async initializeProviders(configs: Record<string, LLMProviderConfig>): Promise<void> {
        // Initialize settings model
        await this.settingsModel.initialize();

        // Initialize each provider
        for (const [providerId, config] of Object.entries(configs)) {
            try {
                const provider = await this.settingsModel.getProvider(providerId);
                if (provider) {
                    this.providers.set(providerId, provider);
                }
            } catch (error) {
                console.error(`[LLMManager] Failed to initialize provider ${providerId}:`, error);
                // Continue with other providers even if one fails
            }
        }
    }

    /**
     * Initializes the Claude service with settings
     * 
     * This method:
     * - Sets up the Claude API client
     * - Configures API credentials
     * - Establishes connection with Anthropic
     * 
     * @param apiKey - API key for Claude service
     * @param model - Model identifier to use
     * @throws Error if initialization fails
     * @private
     */
    private async initializeClaudeService(
        apiKey: string,
        model: string
    ): Promise<void> {
        try {
            if (this.claudeService) {
                this.claudeService = null;
            }

            this.claudeService = new ClaudeService(
                apiKey,
                model,
                this.channelManager,
                this.ownerPersonId
            );

            console.log('[LLMManager] Claude service initialized');
        } catch (error) {
            console.error('[LLMManager] Failed to initialize Claude service:', error);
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
    public async updateProviderSettings(providerId: string, settings: Partial<BaseLLMSettings>): Promise<void> {
        try {
            // Get current config or create default
            let currentConfig: LLMProviderConfig;
            try {
                currentConfig = await this.settingsManager.getProviderConfig(providerId);
            } catch (err) {
                // If config doesn't exist, create a default one based on provider type
                const provider = ProviderRegistry.getInstance().getProvider(providerId);
                if (!provider) {
                    throw new Error(`Unknown provider type: ${providerId}`);
                }

                currentConfig = ProviderRegistry.getInstance().createDefaultConfig(providerId) as LLMProviderConfig;
                if (!currentConfig) {
                    throw new Error(`Failed to create default config for provider: ${providerId}`);
                }
            }

            // Update settings
            const updatedConfig: LLMProviderConfig = {
                ...currentConfig,
                settings: {
                    ...currentConfig.settings,
                    ...settings
                },
                lastUpdated: Date.now()
            };

            // Store as versioned object
            await this.settingsManager.storeProviderConfig(providerId, updatedConfig);

            // Update provider if it exists
            const provider = this.providers.get(providerId);
            if (provider) {
                await provider.updateSettings(updatedConfig.settings);
            }

            // Update AI settings
            const currentAi = await this.settingsManager.getValue('ai');
            const defaultAi = {
                $type$: 'AISettings',
                $version$: 1,
                providers: {},
                summaryConfig: {
                    enabled: false,
                    maxTokens: 4096,
                    temperature: 0.7,
                    topP: 1,
                    frequencyPenalty: 0,
                    presencePenalty: 0
                },
                version: 1
            };

            await this.settingsManager.setValue('ai', {
                ...defaultAi,
                ...currentAi,
                providers: {
                    ...(currentAi?.providers || {}),
                    [providerId]: updatedConfig
                }
            });
        } catch (error) {
            console.error(`Failed to update provider settings:`, error);
            throw error;
        }
    }

    /**
     * Enable or disable a provider
     * 
     * This method:
     * - Validates provider settings
     * - Updates provider state
     * - Creates AI contact and topic if enabling
     * - Logs the change in the journal
     * 
     * @param providerId - ID of the provider to enable/disable
     * @param enabled - Whether to enable or disable
     * @throws Error if operation fails
     */
    public async enableProvider(providerId: string, enabled: boolean): Promise<void> {
        try {
            // Get current settings
            const ai = await this.settingsManager.getValue('ai');
            const config = ai?.providers?.[providerId];
            
            if (!config) {
                throw new Error(`Provider config not found: ${providerId}`);
            }

            // Get owner profile ID
            const me = await this.leuteModel.me();
            const ownerProfile = await me.mainProfile();
            if (!ownerProfile) {
                throw new Error('Owner profile not found');
            }

            // Create AI assistant model
            const aiAssistant = new AIAssistantModel(
                this.topicModel,
                this.leuteModel,
                this.channelManager,
                this.ownerPersonId,
                ownerProfile.idHash,
                this.settingsManager
            );

            // Enable/disable the provider
            if (enabled) {
                // Create AI contact and topic
                await aiAssistant.setProviderEnabled(providerId, true);

                // Initialize provider-specific services
                if (providerId === 'anthropic') {
                    const settings = config.settings as AnthropicSettings;
                    await this.initializeClaudeService(
                        settings.apiKey,
                        settings.model
                    );
                }
            } else {
                // Disable the provider
                await aiAssistant.setProviderEnabled(providerId, false);

                // Cleanup provider-specific services
                if (providerId === 'anthropic') {
                    this.claudeService = null;
                }
            }

            // Update settings
            await this.settingsManager.setValue('ai', {
                ...ai,
                providers: {
                    ...ai.providers,
                    [providerId]: {
                        ...config,
                        enabled
                    }
                }
            });

            console.log(`[LLMManager] ${enabled ? 'Enabled' : 'Disabled'} provider:`, providerId);
        } catch (error) {
            console.error(`[LLMManager] Failed to ${enabled ? 'enable' : 'disable'} provider ${providerId}:`, error);
            throw error instanceof Error ? error : new Error(`Failed to ${enabled ? 'enable' : 'disable'} provider ${providerId}`);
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
} 