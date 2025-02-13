import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash, type VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import { iterateObjects } from '@refinio/one.core/lib/util/iterate-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLM } from '../../recipes/llm';
import { LLMRecipe } from '../../recipes/llm';
import type { LLMProviderConfig, AnthropicSettings, AnthropicProviderConfig } from '../../recipes/llm-types';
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

/**
 * Known model definition with validation info
 */
export interface KnownModelDefinition {
  /** Model identifier */
  id: string;
  /** Model name */
  name: string;
  /** Model architecture */
  architecture: string;
  /** Expected file size in bytes */
  size: number;
  /** Expected SHA256 hash */
  hash?: string;
  /** Download URL */
  url: string;
  /** Model parameters count */
  parameters: number;
  /** Context length */
  contextLength: number;
  /** Recommended thread count */
  threads: number;
  /** Quantization method */
  quantization?: string;
}

/**
 * Known models that can be downloaded and validated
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
 * Event emitted when a new model is imported
 */
export interface ModelImportedEvent {
  filename: string;
  metadata: LLM;
}

/**
 * Event emitted when model loading state changes
 */
export interface ModelLoadingEvent {
  modelId: string;
  state: 'loading' | 'ready' | 'error';
  error?: string;
}

interface ModelMetadata {
  architecture: string;
  contextLength: number;
  parameters: number;
  quantization: string;
  threads: number;
  backend: ModelBackend;
}

/**
 * Possible states for the LLM manager
 */
export type LLMManagerState = 'initializing' | 'ready' | 'error' | 'shutdown';

/**
 * Manager for LLM model lifecycle and resources
 * Initialized with the app owner's identity for managing LLMs
 */
export class LLMManager extends Model {
    private static instance: LLMManager | null = null;
    private loadingModels = new Map<string, boolean>();
    private readonly settingsManager: SettingsManager;
    private claudeService: ClaudeService | null = null;
    
    // Events
    public readonly onModelImported = new OEvent<(metadata: LLM) => void>();
    public readonly onModelsUpdated = new OEvent<() => void>();
    public readonly onModelLoadingStateChanged = new OEvent<(event: ModelLoadingEvent) => void>();
    public readonly onError = new OEvent<(error: Error) => void>();
    public readonly onStateChange = new OEvent<(state: LLMManagerState) => void>();

    // State management
    private _modelState: LLMManagerState = 'initializing';
    private _isInitialized = false;
    private _isShuttingDown = false;

    // Dependencies
    private readonly leuteModel: LeuteModel;
    private readonly channelManager: ChannelManager;
    private readonly topicModel: TopicModel;
    private readonly ownerPersonId: SHA256IdHash<Person>;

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

        // Register for object events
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
     * Get the current manager state
     */
    public getModelState(): LLMManagerState {
        return this._modelState;
    }

    /**
     * Set the model state and notify listeners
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
     * Get the LLMManager singleton instance
     */
    public static async getInstance(
        ownerPersonId: SHA256IdHash<Person>,
        channelManager: ChannelManager,
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        settingsManager: SettingsManager
    ): Promise<LLMManager> {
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
     * Clear the singleton instance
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
     * Initialize the manager
     */
    public async init(): Promise<void> {
        if (this._isInitialized) {
            console.log('[LLMManager] Already initialized');
            return;
        }

        console.log('[LLMManager] Starting initialization');
        this.setModelState('initializing');

        try {
            // Wait for channel manager to be initialized before initializing providers
            await new Promise<void>((resolve, reject) => {
                const timeout = setTimeout(() => {
                    reject(new Error('Channel manager initialization timeout'));
                }, 10000);

                this.channelManager.onUpdated.listen(() => {
                    // Check if we have channels available
                    this.channelManager.channels({}).then(channels => {
                        if (channels.length >= 0) {  // If we can query channels, the manager is initialized
                            clearTimeout(timeout);
                            resolve();
                        }
                    }).catch(err => {
                        clearTimeout(timeout);
                        reject(err);
                    });
                });

                // Check current state
                this.channelManager.channels({}).then(channels => {
                    if (channels.length >= 0) {
                        clearTimeout(timeout);
                        resolve();
                    }
                }).catch(() => {
                    // Ignore error and wait for update
                });
            });

            // Initialize stored providers
            await this.initializeStoredProviders();

            // Mark as initialized and ready
            this._isInitialized = true;
            this.setModelState('ready');
            console.log('[LLMManager] Initialization complete');

        } catch (error) {
            console.error('[LLMManager] Initialization failed:', error);
            this.handleError(error instanceof Error ? error : new Error('Failed to initialize LLM manager'));
            throw error;
        }
    }

    /**
     * Handle errors by updating state and notifying listeners
     */
    private handleError(error: Error): void {
        console.error('[LLMManager] Error:', error);
        this.setModelState('error');
        this.onError.emit(error);
    }

    /**
     * Shutdown the manager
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
     * @private
     */
    private async importModelCore(params: {
      sourcePath: string;
      targetPath: string;
      metadata: Partial<LLM>;
      fileInfo: { size: number };
    }): Promise<LLM> {
      const { sourcePath, targetPath, metadata, fileInfo } = params;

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
    }

    /**
     * Import a model from a URL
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
     * Import a model from a file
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
     * Import a model from an asset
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
     * Get the path to a model file by version hash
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
     * Extract metadata from filename
     * Example: tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf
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
     * List all models owned by this user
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
     * Delete a model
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
     * Find a model by version hash
     */
    private async findModel(versionHash: string): Promise<LLM | undefined> {
      const model = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
      return model?.obj;
    }

    /**
     * Get list of known models
     */
    getKnownModels(): LLM[] {
      return KNOWN_MODELS;
    }

    /**
     * Find a known model by ID
     */
    findKnownModel(id: string): LLM | undefined {
      return KNOWN_MODELS.find(m => m.name === id);
    }

    /**
     * Validate metadata against known models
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
     * Read GGUF header information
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
     * Store a model and return its version hash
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
     * Create a one-to-one topic for the model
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
     * Create or find an identity for the LLM
     * @param name Display name for the LLM
     * @param email Optional email for the identity
     * @returns Promise resolving to the person ID
     */
    public async createLLMIdentity(name: string, email?: string): Promise<SHA256IdHash<Person>> {
      try {
        // First try to create or get existing person
        console.log('[LLMManager] Creating or finding identity for:', name);
        
        let personId: SHA256IdHash<Person>;
        try {
          personId = await createPerson(email || name);
        } catch (err) {
          if (err instanceof Error && err.message.includes('Person already exists')) {
            // This is actually a success case - createPerson returns the existing ID
            // even when throwing this error. We can use this ID.
            personId = err.cause as SHA256IdHash<Person>;
            if (!personId) {
              // If for some reason we don't have the ID in the error cause,
              // try one more time to create which should return the existing ID
              personId = await createPerson(email || name) as SHA256IdHash<Person>;
            }
          } else {
            throw err; // Only rethrow if it's not a "Person already exists" error
          }
        }

        // Now that we have a personId, try to find them in contacts first
        const allContacts = await this.leuteModel.others();
        for (const contact of allContacts) {
          const identities = contact.identities();
          if (identities && identities.includes(personId)) {
            console.log('[LLMManager] Found existing identity in contacts');
            return personId;
          }
        }

        // If we get here, the person exists but isn't in contacts
        // Create profile and someone objects if needed
        try {
          console.log('[LLMManager] Creating profile and someone objects');
          await this.ensureProfileAndSomeone(personId, name);
          return personId;
        } catch (profileErr) {
          // One last check in contacts in case of race condition
          const updatedContacts = await this.leuteModel.others();
          for (const contact of updatedContacts) {
            const identities = contact.identities();
            if (identities && identities.includes(personId)) {
              return personId;
            }
          }
          // Only throw if we really couldn't find or create the profile
          if (profileErr instanceof Error && !profileErr.message.includes('already exists')) {
            throw profileErr;
          }
          // If it's an "already exists" error, we can still use the personId
          return personId;
        }
      } catch (err) {
        // Only log and rethrow if it's not a "Person already exists" error
        if (err instanceof Error && !err.message.includes('Person already exists')) {
          console.error('[LLMManager] Error creating LLM identity:', err);
          throw err;
        }
        // For "Person already exists", just return the ID from the error cause
        return (err as Error).cause as SHA256IdHash<Person>;
      }
    }

    /**
     * Helper to ensure profile and someone objects exist for a person
     * @param personId The person ID to ensure objects for
     * @param name Display name to use
     * @returns The person ID
     */
    private async ensureProfileAndSomeone(personId: SHA256IdHash<Person>, name: string): Promise<SHA256IdHash<Person>> {
      try {
        console.log('[LLMManager] Creating profile for:', name);
        
        // Create profile owned by the owner
        const profile = await ProfileModel.constructWithNewProfile(
          personId,
          this.ownerPersonId,
          'default'
        );
        console.log('[LLMManager] Profile created:', profile.idHash);

        // Create someone with the profile
        console.log('[LLMManager] Creating someone object');
        const someone = await SomeoneModel.constructWithNewSomeone(
          name,
          profile.idHash
        );
        console.log('[LLMManager] Someone created:', someone.idHash);

        // Get initial contacts for comparison
        const beforeContacts = await this.leuteModel.others();
        console.log('[LLMManager] Current contacts:', beforeContacts.length);

        // Add as contact
        console.log('[LLMManager] Adding to contacts');
        await this.leuteModel.addSomeoneElse(someone.idHash);

        // Get updated contacts and verify
        const afterContacts = await this.leuteModel.others();
        console.log('[LLMManager] Contacts after add:', afterContacts.length);

        // Verify contact was added
        const addedContact = afterContacts.find(contact => {
          const identities = contact.identities();
          return identities && identities.includes(personId);
        });

        if (!addedContact) {
          // Check if the contact exists in the model's internal state
          const others = await this.leuteModel.others();
          const existingContact = others.find(contact => {
            const identities = contact.identities();
            return identities && identities.includes(personId);
          });

          if (!existingContact) {
            throw new Error('Contact not found after addition');
          }
        }

        console.log('[LLMManager] Contact verified successfully');

        // Create a one-to-one topic for chat
        console.log('[LLMManager] Creating chat topic');
        const topic = await this.topicModel.createOneToOneTopic(
          this.ownerPersonId,
          personId,
          this.ownerPersonId  // Owner is the channel owner
        );
        console.log('[LLMManager] Topic created:', topic.id);

        // Create journal entries with proper ID hashing
        const profileEntryId = await calculateIdHashOfObj({
          type: 'ai-profile-created',
          timestamp: Date.now(),
          personId,
          profileId: profile.idHash
        });

        const topicEntryId = await calculateIdHashOfObj({
          type: 'ai-topic-created',
          timestamp: Date.now(),
          personId,
          topicId: topic.id
        });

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

        const topicJournalEntry: JournalEntry = {
          $type$: 'JournalEntry',
          $version$: 1,
          timestamp: Date.now(),
          type: 'ai-topic-created',
          data: {
            personId,
            topicId: topic.id,
            name,
            type: 'one-to-one'
          }
        };

        // Post journal entries to channel
        console.log('[LLMManager] Creating journal entries');
        await Promise.all([
          this.channelManager.postToChannel('journal', profileJournalEntry),
          this.channelManager.postToChannel('journal', topicJournalEntry)
        ]);
        console.log('[LLMManager] Journal entries created');

        return personId;
      } catch (err) {
        console.error('[LLMManager] Error in ensureProfileAndSomeone:', err);
        
        // Check if profile/contact already exists
        const others = await this.leuteModel.others();
        console.log('[LLMManager] Checking existing contacts:', others.length);
        for (const other of others) {
          const identities = other.identities();
          if (identities && identities.includes(personId)) {
            console.log('[LLMManager] Found existing profile for person');
            return personId;
          }
        }
        
        throw err;
      }
    }

    /**
     * Check if a model is currently loading
     */
    isModelLoading(modelId: string): boolean {
      return this.loadingModels.get(modelId) || false;
    }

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
     * Initialize stored providers from ONE objects
     * @public
     */
    public async initializeStoredProviders(): Promise<void> {
        try {
            // Get provider settings
            const settings = await this.settingsManager.getValue('ai');
            console.log('[LLMManager] Provider settings:', settings);

            if (!settings?.providers) {
                console.log('[LLMManager] No provider configurations found');
                return;
            }

            // Initialize Anthropic if configured
            const anthropicConfig = settings.providers.anthropic as AnthropicProviderConfig;
            console.log('[LLMManager] Anthropic config:', anthropicConfig);

            if (anthropicConfig?.enabled) {
                const security = await this.settingsManager.getValue('security');
                console.log('[LLMManager] Security settings:', {
                    hasAnthropicKey: !!security?.apiKeys?.anthropic
                });

                if (!security?.apiKeys?.anthropic) {
                    console.warn('[LLMManager] Anthropic provider configured but no API key found');
                    return;
                }

                const anthropicSettings = anthropicConfig.settings;
                console.log('[LLMManager] Initializing Claude service with settings:', {
                    model: anthropicSettings.model || 'claude-3-sonnet',
                    email: anthropicSettings.email || '',
                    maxTokens: anthropicSettings.maxTokens || 4096,
                    temperature: anthropicSettings.temperature || 0.7
                });

                await this.initializeClaudeService({
                    apiKey: security.apiKeys.anthropic,
                    model: anthropicSettings.model || 'claude-3-sonnet',
                    email: anthropicSettings.email || '',
                    maxTokens: anthropicSettings.maxTokens || 4096,
                    temperature: anthropicSettings.temperature || 0.7
                });
            }
        } catch (error) {
            console.error('[LLMManager] Failed to initialize providers:', error);
            this.handleError(error instanceof Error ? error : new Error('Failed to initialize providers'));
        }
    }

    /**
     * Initialize Claude service with settings
     * @throws Error if initialization fails
     */
    private async initializeClaudeService(settings: AnthropicSettings): Promise<void> {
      try {
        if (!settings.apiKey) {
          throw new Error('API key is required for Claude service');
        }

        // Validate settings
        const model = settings.model || 'claude-3-sonnet';
        const validModels = ['claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku'];
        if (!validModels.includes(model)) {
          throw new Error(`Invalid Claude model: ${model}. Must be one of: ${validModels.join(', ')}`);
        }

        // Create or get Claude identity with consistent email format
        const email = settings.email || 'claude@anthropic.ai';
        const personId = await this.createLLMIdentity('Claude', email);

        // Initialize service
        this.claudeService = new ClaudeService(
          settings.apiKey,
          model,
          this.channelManager,
          personId
        );

        // Create journal entry for initialization
        await this.createJournalEntry('llm-provider-initialized', {
          provider: 'anthropic',
          model,
          capabilities: ['chat', 'inference', 'tool_calling', 'code']
        });

        console.log('[LLMManager] Claude service initialized successfully');
      } catch (err) {
        console.error('[LLMManager] Failed to initialize Claude service:', err);
        this.claudeService = null; // Reset service on failure
        throw err;
      }
    }

    /**
     * Get the Claude service instance
     * @throws Error if Claude service is not initialized
     */
    public getClaudeService(): ClaudeService {
      if (!this.claudeService) {
        throw new Error('Claude service not initialized');
      }
      return this.claudeService;
    }

    /**
     * Create a journal entry
     * The timestamp field is used for ID calculation (isId: true in recipe)
     */
    private async createJournalEntry(type: string, data: object): Promise<void> {
      const entry: JournalEntry = {
        $type$: 'JournalEntry',
        $version$: 1,
        timestamp: Date.now(),  // Used for ID calculation
        type,
        data
      };

      await this.channelManager.postToChannel('journal', entry);
    }

    /**
     * Get metadata for a specific provider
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
} 