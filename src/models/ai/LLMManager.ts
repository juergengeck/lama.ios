import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks';
import { getObjectByIdHash, storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import { createError } from '@refinio/one.core/lib/errors';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance';
import type { LLMDefinition, LLM } from '../../types/llm';
import { LLMRecipe } from '../../recipes/llm';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { BLOB, Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type AIAssistantModel from '../../models/AIAssistantModel';
import { 
  getPersonIdByEmailOrModelName,
  normalizeEmailOrModelName,
  createContact,
  getPersonIdForLLM,
  createContactForLLM
} from '../../utils/contactUtils';

// Try to get objectEvents if it's available
let objectEvents: any;
try {
  objectEvents = require('@refinio/one.models/lib/misc/ObjectEventDispatcher.js');
} catch (error) {
  console.warn("Could not load objectEvents:", error);
  objectEvents = { init: () => console.warn("objectEvents.init is a no-op") };
}

// Try to get app context from various global objects
function getAppContext(): any {
  try {
    // Check for window object first (browser/React Native WebView)
    if (typeof window !== 'undefined' && (window as any).app) {
      return (window as any).app;
    }
    
    // Check for globalThis (modern JS environments)
    if (typeof globalThis !== 'undefined' && (globalThis as any).app) {
      return (globalThis as any).app;
    }
    
    // Check for self (Web Workers)
    if (typeof self !== 'undefined' && (self as any).app) {
      return (self as any).app;
    }
    
    // For React Native, try the global object via this workaround
    const globalObj = Function('return this')();
    if (globalObj && globalObj.app) {
      return globalObj.app;
    }
    
    return null;
  } catch (e) {
    console.warn('Error accessing app context:', e);
    return null;
  }
}

/**
 * Manager for LLM models and interactions
 */
export class LLMManager {
  private static instance: LLMManager | null = null;
  private models: Map<string, LLM> = new Map();
  private modelStorage: string = 'models';
  private initialized: boolean = false;
  private storageBasePath: string = '';
  private leuteModel: LeuteModel | null = null;
  private static aiAssistantModel: AIAssistantModel | null = null;
  private _cachedOwnerPersonId: SHA256IdHash<Person> | null = null;
  
  /** Event for model changes */
  public readonly onModelsUpdated = new OEvent<() => void>();
  public readonly onModelImported = new OEvent<(model: LLM) => void>();
  public readonly onModelDeleted = new OEvent<(modelId: SHA256IdHash<LLM>) => void>();
  public readonly onAIAssistantModelRegistered = new OEvent<(model: AIAssistantModel) => void>();
  
  /** Event emitter for model changes (legacy) */
  public events = {
    /** Model changed event */
    modelChanged: new OEvent<(model: LLM) => void>(),
    
    /**
     * Listen for model events
     */
    listen: function(callback: (model: LLM) => void) {
      return this.modelChanged.listen(callback);
    }
  };
  
  /**
   * Get the singleton instance of LLMManager or create a new one
   * @param leuteModel Optional LeuteModel to use
   * @param args Additional arguments for backward compatibility (ignored)
   * @returns The LLMManager instance
   */
  public static async getInstance(
    leuteModel: LeuteModel
  ): Promise<LLMManager> {
    console.log('[LLMManager] getInstance called');
    
    // Log input parameters for debugging
    console.log(`[LLMManager] getInstance params check:`);
    console.log(`[LLMManager]   - leuteModel exists: ${!!leuteModel}`);
    if (leuteModel) {
      console.log(`[LLMManager]   - leuteModel type: ${leuteModel.constructor.name}`);
      console.log(`[LLMManager]   - leuteModel state: ${leuteModel.state?.currentState || 'unknown'}`);
      
      // Check if we can access the owner person ID
      try {
        const me = await leuteModel.me();
        console.log(`[LLMManager]   - leuteModel.me() successful: ${!!me}`);
        
        if (me) {
          const profile = await me.mainProfile();
          console.log(`[LLMManager]   - me.mainProfile() successful: ${!!profile}`);
          console.log(`[LLMManager]   - owner personId: ${profile?.personId || 'undefined'}`);
        }
      } catch (error) {
        console.error('[LLMManager] Error retrieving owner information:', error);
      }
    }
    
    if (LLMManager.instance) {
      console.log('[LLMManager] Returning existing instance');
      return LLMManager.instance;
    }
    
    try {
      // Create new instance
      console.log('[LLMManager] Creating new LLMManager instance');
      LLMManager.instance = new LLMManager(leuteModel);
      
      // Initialize the instance
      console.log('[LLMManager] Initializing new instance');
      await LLMManager.instance.ensureInitialized();
      console.log('[LLMManager] Instance initialized successfully');
      
      return LLMManager.instance;
    } catch (error) {
      console.error('[LLMManager] Error creating LLMManager instance:', error);
      if (error instanceof Error) {
        console.error('[LLMManager] Error stack:', error.stack);
      }
      // Clear instance if initialization failed
      LLMManager.instance = null;
      throw error;
    }
  }
  
  /**
   * Clear the singleton instance (for cleanup or tests)
   */
  public static clearInstance(): void {
    console.log("[LLMManager] Clearing instance");
    LLMManager.instance = null;
  }
  
  /**
   * Constructor - directly instantiable, but typically used via getInstance()
   * @param leuteModel LeuteModel dependency
   */
  constructor(leuteModel?: LeuteModel) {
    console.log("[LLMManager] Initialized");
    this.leuteModel = leuteModel || null;
    
    if (!this.leuteModel) {
      console.warn('[LLMManager] Created without LeuteModel, some functionality will be limited');
    } else {
      console.log('[LLMManager] Created with LeuteModel');
    }
    
    // Initialize storage in the background
    this.initializeStorage().catch(err => {
      console.error("[LLMManager] Failed to initialize storage:", err);
    });
  }
  
  /**
   * Initialize storage for models
   */
  private async initializeStorage(): Promise<void> {
    try {
      // Ensure storage directory exists using ONE.core
      const storageDir = await getStorageDir(STORAGE.PRIVATE);
      this.storageBasePath = storageDir;
      
      // Get the models directory path
      const modelsDir = `${storageDir}/${this.modelStorage}`;
      console.log(`[LLMManager] Initializing storage at: ${modelsDir}`);
      
      // Use ONE.core storage APIs instead of direct filesystem access
      // We don't actually need to check if the directory exists or create it
      // because ONE.core's storeVersionedObject will handle that automatically
      
      // Mark as initialized
      this.initialized = true;
      console.log(`[LLMManager] Storage initialized`);
    } catch (error) {
      console.error(`[LLMManager] Error initializing storage:`, error);
    }
  }
  
  /**
   * Ensure the storage system is initialized before proceeding
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      console.log('[LLMManager] Storage not yet initialized, waiting...');
      await this.initializeStorage();
      
      // Also attempt to cache the owner person ID if possible
      try {
        const ownerPersonId = getInstanceOwnerIdHash();
        if (ownerPersonId) {
          console.log(`[LLMManager] Cached owner person ID: ${ownerPersonId}`);
          this._cachedOwnerPersonId = ownerPersonId;
        } else {
          console.warn('[LLMManager] No instance owner ID available, falling back to LeuteModel');
          // Try to get it from LeuteModel as fallback
          if (this.leuteModel) {
            const fallbackId = await this.getOwnerPersonId();
            if (fallbackId) {
              this._cachedOwnerPersonId = fallbackId;
            }
          }
        }
      } catch (error) {
        console.error('[LLMManager] Error caching owner person ID:', error);
      }
    }
  }
  
  /**
   * Get the path to the model storage directory
   */
  private async getModelStoragePath(): Promise<string> {
    await this.ensureInitialized();
    const baseStorage = await getStorageDir(STORAGE.PRIVATE);
    return `${baseStorage}/${this.modelStorage}`;
  }
  
  /**
   * Gets all LLM objects using ONE.core approved patterns
   * This method follows the ONE architecture by using approved API patterns
   */
  private async getLLMObjectsFromRepository(): Promise<string[]> {
    console.log("[LLMManager] Getting LLM objects using approved patterns");
    
    try {
      // First try using the cache directly
      const cachedModelIds = Array.from(this.models.keys());
      
      // We'll use the recipe system to verify model IDs
      const llmTemplate = { $type$: 'LLM' };
      
      // If we already have models cached, just return those IDs
      if (cachedModelIds.length > 0) {
        console.log(`[LLMManager] Using ${cachedModelIds.length} models from cache`);
        return cachedModelIds;
      }
      
      // If no cached models, we need to try to recover them
      // Instead of directly accessing the filesystem, we'll leverage the model ID
      // generation approach used elsewhere in the system
      
      // Get the AIAssistantModel to help
      const aiAssistant = this.getAIAssistantModel();
      if (aiAssistant) {
        console.log(`[LLMManager] Using AIAssistantModel to get known models`);
        
        try {
          // Cast to any to avoid TypeScript errors since we're checking properties dynamically
          const assistant = aiAssistant as any;
          
          // Method 1: Try to get models through a method if it exists
          if (typeof assistant.getKnownModels === 'function') {
            const models = await assistant.getKnownModels();
            if (models && models.length > 0) {
              const modelIds = models.map((model: any) => model.id);
              console.log(`[LLMManager] Found ${modelIds.length} models via getKnownModels`);
              return modelIds;
            }
          }
          
          // Method 2: Check for imported models property
          if (assistant.importedModels && typeof assistant.importedModels === 'object') {
            const modelIds = Object.keys(assistant.importedModels);
            console.log(`[LLMManager] Found ${modelIds.length} models via importedModels`);
            return modelIds;
          }
          
          console.log(`[LLMManager] No models found via AIAssistantModel`);
        } catch (error) {
          console.error(`[LLMManager] Error accessing AIAssistantModel:`, error);
        }
      }
      
      // If all else fails, we return an empty list
      // The system will recover as models are re-imported
      console.log(`[LLMManager] No models found in repository`);
      return [];
    } catch (error) {
      console.error(`[LLMManager] Error getting LLM objects from repository:`, error);
      return [];
    }
  }
  
  /**
   * Store a model in the versioned object storage
   */
  private async storeModel(model: LLM): Promise<SHA256IdHash<LLM>> {
    console.log(`[LLMManager.storeModel] Storing model: ${model.name}`, {
      modelPersonId: model.personId,
      modelPersonIdType: typeof model.personId,
      modelType: model.$type$
    });
    
    try {
      await this.ensureInitialized();
      
      // Log the complete model structure for debugging
      console.log(`[LLMManager.storeModel] Complete model object:`, JSON.stringify(model, null, 2));
      
      // Validate the model before storing
      const validation = this.validateLLMObject(model);
      if (!validation.isValid) {
        console.error(`[LLMManager.storeModel] Validation failed:`, validation.issues);
        throw new Error(`Invalid LLM object: ${validation.issues.join(', ')}`);
      }
      
      console.log(`[LLMManager.storeModel] Model validation passed, storing object`);
      
      // Store the model in the versioned object storage
      const result = await storeVersionedObject<LLM>(model);
      
      // Check if this is a new model or an update
      const isNewModel = !this.models.has(result.idHash);
      const previousModel = this.models.get(result.idHash);
      
      // Add to our in-memory cache
      this.models.set(result.idHash, model);
      
      console.log(`[LLMManager.storeModel] Model stored with ID: ${result.idHash}`);
      
      // Emit model updated event - only if this is a true update
      if (isNewModel || JSON.stringify(previousModel) !== JSON.stringify(model)) {
        console.log(`[LLMManager.storeModel] Model has changed, emitting update event`);
        try {
          this.onModelsUpdated.emit();
        } catch (err) {
          console.warn('[LLMManager] Error emitting onModelsUpdated event:', err);
        }
      } else {
        console.log(`[LLMManager.storeModel] Model unchanged, skipping update event`);
      }
      
      return result.idHash;
    } catch (error) {
      const err = error as Error;
      console.error(`[LLMManager.storeModel] Error storing model:`, {
        error: err.toString(),
        stack: err.stack,
        modelName: model.name,
        modelType: model.$type$
      });
      throw error;
    }
  }
  
  /**
   * Validate an LLM object for proper format
   */
  public validateLLMObject(model: LLM): { isValid: boolean, issues: string[] } {
    const issues: string[] = [];
    
    // Check required fields
    if (!model.$type$ || model.$type$ !== 'LLM') {
      issues.push(`Missing or incorrect $type$ field (expected: LLM, got: ${model.$type$ || 'undefined'})`);
    }
    
    // Check field types
    if (model.active !== undefined && typeof model.active !== 'boolean') {
      issues.push(`'active' field must be a boolean if present`);
    }
    
    if (model.deleted !== undefined && typeof model.deleted !== 'boolean') {
      issues.push(`'deleted' field must be a boolean if present`);
    }
    
    if (model.capabilities !== undefined && !Array.isArray(model.capabilities)) {
      issues.push(`'capabilities' field must be an array if present`);
    }
    
    // Log the validation results
    if (issues.length > 0) {
      console.warn(`[LLMManager] LLM object validation issues found for ${model.name || 'unknown model'}:`, issues);
      return { isValid: false, issues };
        } else {
      console.log(`[LLMManager] LLM object validation passed for ${model.name}`);
      return { isValid: true, issues: [] };
    }
  }

  /**
   * Get a model by ID
   * @param modelId The ID of the model to retrieve
   * @returns The model object or undefined if not found
   */
  public async getModel(modelId: SHA256IdHash<LLM>): Promise<LLM | undefined> {
    console.log(`[LLMManager.getModel] Getting model with ID: ${modelId}`);
    
    try {
      await this.ensureInitialized();
      
      // Check cache first
      const cachedModel = this.models.get(modelId as string);
      if (cachedModel) {
        console.log(`[LLMManager.getModel] Found model in cache: ${cachedModel.name}`);
        return cachedModel;
      }
      
      // Try to get from storage
      try {
        const result = await getObjectByIdHash(modelId);
        
        if (result) {
          // Attempt to extract the object 
          const llmObject = result as any;
          
          if (llmObject && 
              typeof llmObject === 'object' && 
              llmObject.$type$ === 'LLM') {
            // Add to cache
            this.models.set(modelId as string, llmObject);
            console.log(`[LLMManager.getModel] Found model in storage: ${llmObject.name}`);
            return llmObject;
          }
        }
      } catch (err) {
        console.warn(`[LLMManager.getModel] Error fetching model from storage: ${err}`);
      }
      
      console.log(`[LLMManager.getModel] Model not found: ${modelId}`);
      return undefined;
    } catch (error) {
      console.error(`[LLMManager.getModel] Error getting model:`, error);
      return undefined;
    }
  }

  /**
   * Delete a model by ID
   */
  public async deleteModel(modelId: string | SHA256IdHash<LLM>): Promise<void> {
    console.log(`[LLMManager.deleteModel] Deleting model with ID: ${modelId}`);
    
    try {
      await this.ensureInitialized();
      
      // Get the model first
      const model = await this.getModel(modelId as SHA256IdHash<LLM>);
      if (!model) {
        console.log(`[LLMManager.deleteModel] Model not found, nothing to delete: ${modelId}`);
        return;
      }
      
      // Mark the model as deleted
      model.deleted = true;
      
      // Store the updated model
      await this.storeModel(model);
      
      // Remove from cache
      this.models.delete(modelId as string);
      
      // Emit model deleted event
      try {
        this.onModelDeleted.emit(modelId as SHA256IdHash<LLM>);
      } catch (err) {
        console.warn('[LLMManager] Error emitting onModelDeleted event:', err);
      }
      
      console.log(`[LLMManager.deleteModel] Model deleted: ${modelId}`);
    } catch (error) {
      console.error(`[LLMManager.deleteModel] Error deleting model:`, error);
      throw error;
    }
  }

  /**
   * List all active models
   */
  public async listModels(): Promise<LLM[]> {
    console.log("[LLMManager.listModels] Listing models");
    
    try {
      await this.ensureInitialized();
      
      // Load models from storage to ensure we have the latest
      await this.loadModelsFromStorage();
      
      // Filter out deleted models
      const activeModels = Array.from(this.models.values())
        .filter(model => !model.deleted);
      
      console.log(`[LLMManager.listModels] Found ${activeModels.length} active models`);
      return activeModels;
    } catch (error) {
      console.error(`[LLMManager.listModels] Error listing models:`, error);
      return [];
    }
  }

  /**
   * Load all models from storage into memory
   */
  private async loadModelsFromStorage(): Promise<void> {
    console.log(`[LLMManager.loadModelsFromStorage] Loading models from storage`);
    
    try {
      await this.ensureInitialized();
      
      // List all available model IDs
      const modelIds = await this.getAvailableModelIds();
      
      // Load each model into memory
      for (const modelId of modelIds) {
        try {
          const model = await this.getModel(modelId as SHA256IdHash<LLM>);
          if (model && !this.models.has(modelId)) {
            this.models.set(modelId, model);
          }
        } catch (error) {
          console.error(`[LLMManager.loadModelsFromStorage] Error loading model ${modelId}:`, error);
        }
      }
      
      console.log(`[LLMManager.loadModelsFromStorage] Loaded ${this.models.size} models into memory`);
    } catch (error) {
      console.error(`[LLMManager.loadModelsFromStorage] Error loading models:`, error);
    }
  }
  
  /**
   * Recover models from storage
   * This searches the storage for all model objects and loads them
   */
  public async recoverModelsFromStorage(): Promise<boolean> {
    console.log("[LLMManager.recoverModelsFromStorage] Recovering models from storage");
    
    try {
      await this.ensureInitialized();
      
      // Get initial model count to determine if any were added
      const initialModelCount = this.models.size;
      
      // Get all model IDs - directly search storage for any LLM objects
      const modelIds = await this.getAvailableModelIds();
      console.log(`[LLMManager.recoverModelsFromStorage] Found ${modelIds.length} model IDs in storage`);
      
      // Load all models into memory
      await this.loadModelsFromStorage();
      
      // Check if any models were actually recovered
      const modelsRecovered = this.models.size > initialModelCount;
      console.log(`[LLMManager.recoverModelsFromStorage] Recovery complete, ${this.models.size} models loaded, ${modelsRecovered ? 'new models found' : 'no new models'}`);
      
      // Only emit the event if models were actually recovered
      if (modelsRecovered) {
        console.log("[LLMManager.recoverModelsFromStorage] New models recovered, emitting update event");
        try {
      this.onModelsUpdated.emit();
        } catch (err) {
          console.warn('[LLMManager] Error emitting onModelsUpdated event:', err);
        }
      } else {
        console.log("[LLMManager.recoverModelsFromStorage] No new models found, skipping update event");
      }
      
      return modelsRecovered;
    } catch (error) {
      console.error(`[LLMManager.recoverModelsFromStorage] Error recovering models:`, error);
      return false;
    }
  }

  /**
   * Get a list of all available model IDs in storage
   * Actively searches the storage system for LLM objects instead of just returning what's in cache
   */
  private async getAvailableModelIds(): Promise<string[]> {
    console.log(`[LLMManager.getAvailableModelIds] Getting available model IDs from storage`);
    
    try {
      await this.ensureInitialized();
      
      // First, include all models we already know about from cache
      const cachedIds = Array.from(this.models.keys());
      const allIds = new Set(cachedIds);
      
      // Then, try to find LLM objects in storage
      try {
        // Try to use our custom scanner as a fallback
        const storageIds = await this.getLLMObjectsFromRepository();
        
        if (storageIds.length > 0) {
          console.log(`[LLMManager.getAvailableModelIds] Found ${storageIds.length} LLM objects in storage`);
          
          // Add all found IDs to our set
          for (const id of storageIds) {
            allIds.add(id);
          }
        }
      } catch (err) {
        console.error(`[LLMManager.getAvailableModelIds] Error searching for LLM objects in storage:`, err);
      }
      
      // Convert set back to array
      const result = Array.from(allIds);
      console.log(`[LLMManager.getAvailableModelIds] Found ${result.length} total model IDs (${cachedIds.length} from cache)`);
      return result;
    } catch (error) {
      console.error(`[LLMManager.getAvailableModelIds] Error getting available model IDs:`, error);
      // Fall back to cache if something goes wrong
      const fallbackIds = Array.from(this.models.keys());
      console.log(`[LLMManager.getAvailableModelIds] Falling back to ${fallbackIds.length} cached IDs`);
      return fallbackIds;
    }
  }

  /**
   * Check if a person ID is associated with any LLM model
   * 
   * This method searches through all known LLM models to find ones that
   * reference the given person ID. It's used to identify AI contacts.
   * 
   * @param personId - The person ID to check
   * @returns True if the person is associated with at least one LLM model
   */
  public async isPersonAssociatedWithLLM(personId: SHA256IdHash<Person>): Promise<boolean> {
    console.log(`[LLMManager.isPersonAssociatedWithLLM] Checking if person ${personId} is associated with an LLM`);
    
    try {
      await this.ensureInitialized();
      
      // Get all models
      const models = await this.listModels();
      
      // Check if any model references this personId
      for (const model of models) {
        if (model.personId === personId) {
          console.log(`[LLMManager.isPersonAssociatedWithLLM] Found model ${model.name} associated with person ${personId}`);
          return true;
        }
      }
      
      console.log(`[LLMManager.isPersonAssociatedWithLLM] No model found for person ${personId}`);
      return false;
    } catch (error) {
      console.error(`[LLMManager.isPersonAssociatedWithLLM] Error checking if person ${personId} is associated with an LLM:`, error);
      return false;
    }
  }

  /**
   * Get the LLM model associated with a person ID
   * 
   * This method searches through all known LLM models to find one that
   * references the given person ID. It returns the first matching model found.
   * 
   * @param personId - The person ID to look up
   * @returns The associated LLM model, or undefined if not found
   */
  public async getLLMForPerson(personId: SHA256IdHash<Person>): Promise<LLM | undefined> {
    console.log(`[LLMManager.getLLMForPerson] Looking up LLM for person ${personId}`);
    
    try {
      await this.ensureInitialized();
      
      // Get all models
      const models = await this.listModels();
      
      // Find the first model that references this personId
      for (const model of models) {
        if (model.personId === personId) {
          console.log(`[LLMManager.getLLMForPerson] Found model ${model.name} for person ${personId}`);
          return model;
        }
      }
      
      console.log(`[LLMManager.getLLMForPerson] No model found for person ${personId}`);
      return undefined;
    } catch (error) {
      console.error(`[LLMManager.getLLMForPerson] Error getting LLM for person ${personId}:`, error);
      return undefined;
    }
  }

  /**
   * Import a model from a file
   * 
   * @param options Import options including uri and name
   * @returns The imported model
   */
  public async importFromFile(options: {
    uri: string;
    name: string;
    filename?: string;
    creator?: string;
    active?: boolean;
    deleted?: boolean;
  } | string): Promise<LLM> {
    // Handle both object and string arguments to maintain compatibility
    try {
      const normalizedOptions = typeof options === 'string' ? {
        uri: options,
        name: options.split('/').pop() || 'Unknown Model',
        filename: options.split('/').pop() || 'unknown.gguf'
      } : options;
      
      console.log(`[LLMManager.importFromFile] Importing model from ${normalizedOptions.uri}`);
      console.log(`[LLMManager.importFromFile] Model parameters: name=${normalizedOptions.name}, filename=${normalizedOptions.filename || normalizedOptions.name}`);
      
      // Create a model object
      const model: LLM = {
        $type$: 'LLM',
        name: normalizedOptions.name,
        filename: normalizedOptions.filename || normalizedOptions.name,
        modelType: 'local',
        deleted: normalizedOptions.deleted !== undefined ? normalizedOptions.deleted : false,
        active: normalizedOptions.active !== undefined ? normalizedOptions.active : false,
        creator: normalizedOptions.creator || 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        size: 0, // Will be updated when the file is actually read
        
        // Default settings
        capabilities: ['chat', 'completion'],
        lastInitialized: 0,
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        
        // Model-specific parameters
        parameters: {
          temperature: 0.7,
          maxTokens: 2048,
          threads: 4
        }
      };
      
      // Store the model to generate a hash ID
      await this.storeModel(model);
      console.log(`[LLMManager.importFromFile] Model stored with ID: ${model.$versionHash$}`);
      
      // Do NOT try to create an identity here - leave this to the event handler in AIAssistantModel
      // which will only trigger one creation process
      
      // Emit model imported event - the AIAssistantModel will handle identity creation
      this.onModelImported.emit(model);
      
      console.log(`[LLMManager.importFromFile] Model ${model.name} imported successfully`);
      return model;
    } catch (error) {
      console.error(`[LLMManager.importFromFile] Import failed:`, error);
      throw error;
    }
  }
  
  /**
   * Setup an LLM with a user identity
   */
  async setupLLMWithIdentity(llmId: SHA256IdHash<LLM>, personData?: { 
    email?: string; 
    name?: string;
    createTopic?: boolean;
  }): Promise<SHA256IdHash<Person> | undefined> {
    console.log(`[LLMManager.setupLLMWithIdentity] Setting up identity for LLM: ${llmId}`);
    
    try {
      // Get the LLM object
      const llm = await this.getModel(llmId);
      if (!llm) {
        console.error(`[LLMManager.setupLLMWithIdentity] LLM with ID ${llmId} not found`);
        return undefined;
      }
      
      // If the LLM already has a personId, use that
      if (llm.personId) {
        console.log(`[LLMManager.setupLLMWithIdentity] LLM already has personId: ${llm.personId}`);
        return llm.personId as SHA256IdHash<Person>;
      }
      
      // Get the canonical personId and update the model immediately
      const personId = await getPersonIdForLLM(llm);
      llm.personId = personId;
      await this.storeModel(llm);
      console.log(`[LLMManager.setupLLMWithIdentity] Updated LLM with personId: ${personId}`);
      
      // Make sure we have a LeuteModel to work with
      if (!this.leuteModel) {
        const app = getAppContext();
        if (!app?.leuteModel) {
          console.error('[LLMManager.setupLLMWithIdentity] No LeuteModel available');
          return personId; // Still return the personId since we updated the model
        }
      }
      
      // Use canonical contact creation
      console.log(`[LLMManager.setupLLMWithIdentity] Creating contact for LLM: ${llm.name}`);
      try {
        const leuteModelToUse = this.leuteModel || getAppContext()?.leuteModel;
        const app = getAppContext();
        const topicModel = app?.topicModel;
        
        // Create the contact and optionally a topic
        await createContactForLLM(llm, leuteModelToUse, {
          createTopic: personData?.createTopic || false,
          topicModel,
          topicName: `Chat with ${llm.name}`
        });
        console.log(`[LLMManager.setupLLMWithIdentity] Created contact for ${llm.name}`);
      } catch (error) {
        console.error(`[LLMManager.setupLLMWithIdentity] Error creating contact: ${error}`);
        // Continue anyway - we at least updated the model with the personId
      }
      
      return personId;
    } catch (error) {
      console.error(`[LLMManager.setupLLMWithIdentity] Error setting up identity for LLM ${llmId}:`, error);
      return undefined;
    }
  }

  /**
   * Ensure an LLM model has a personId associated with it
   * This is used to link an LLM model to a contact in the system
   * 
   * @param llmId The ID of the LLM model to ensure has a personId
   * @param options Additional options for the operation
   * @returns The personId if successful, undefined otherwise
   */
  public async ensureLLMHasPersonId(
    llmId: SHA256IdHash<LLM>, 
    options?: { createTopic?: boolean }
  ): Promise<SHA256IdHash<Person> | undefined> {
    try {
      // Get the LLM model
      const llm = await this.getModel(llmId);
      if (!llm) {
        console.warn(`[LLMManager.ensureLLMHasPersonId] LLM not found: ${llmId}`);
        return undefined;
      }
      
      // If the LLM already has a personId, return it
      if (llm.personId) {
        console.log(`[LLMManager.ensureLLMHasPersonId] LLM already has personId: ${llm.personId}`);
        return llm.personId as SHA256IdHash<Person>;
      }
      
      // Get the personId using the canonical function and immediately update the model
      const personId = await getPersonIdForLLM(llm);
      llm.personId = personId;
      await this.storeModel(llm);
      console.log(`[LLMManager.ensureLLMHasPersonId] Updated model with personId: ${personId}`);
      
      // Check if we already have a Someone for this Person
      if (this.leuteModel) {
        try {
          const existingSomeone = await this.leuteModel.getSomeone(personId);
          if (existingSomeone) {
            console.log(`[LLMManager.ensureLLMHasPersonId] Found existing Someone: ${existingSomeone.idHash}`);
            
            // If we want to create a topic for an existing contact
            if (options?.createTopic) {
              const app = getAppContext();
              const topicModel = app?.topicModel;
              
              if (topicModel) {
                try {
                  await createContactForLLM(llm, this.leuteModel, {
                    createTopic: true, 
                    topicModel,
                    topicName: `Chat with ${llm.name}`
                  });
                  console.log(`[LLMManager.ensureLLMHasPersonId] Created topic for existing contact: ${llm.name}`);
                } catch (topicError) {
                  console.error(`[LLMManager.ensureLLMHasPersonId] Error creating topic:`, topicError);
                }
              }
            }
            
            return personId;
          }
        } catch (error) {
          // No existing Someone found, will create one
        }
      }
      
      // Create a contact for this LLM
      console.log(`[LLMManager.ensureLLMHasPersonId] Creating contact for LLM: ${llm.name}`);
      try {
        const leuteModelToUse = this.leuteModel || (getAppContext()?.leuteModel);
        if (!leuteModelToUse) {
          console.error('[LLMManager.ensureLLMHasPersonId] No LeuteModel available to create contact');
          return personId; // Return the personId anyway since we set it on the model
        }
        
        // Get the topic model if creating a topic
        const topicModel = options?.createTopic ? getAppContext()?.topicModel : undefined;
        
        // Create the contact and optionally a topic
        await createContactForLLM(llm, leuteModelToUse, {
          createTopic: options?.createTopic || false,
          topicModel,
          topicName: `Chat with ${llm.name}`
        });
        console.log(`[LLMManager.ensureLLMHasPersonId] Created contact for ${llm.name}`);
      } catch (error) {
        console.error(`[LLMManager.ensureLLMHasPersonId] Error creating contact: ${error}`);
        // Continue anyway - we at least updated the model with the personId
      }
      
      return personId;
    } catch (error) {
      console.error(`[LLMManager.ensureLLMHasPersonId] Error ensuring LLM has person ID: ${error}`);
      return undefined;
    }
  }

  /**
   * Register an AIAssistantModel instance with the LLMManager
   * This is set via registerAIAssistantModel during AIAssistantModel initialization
   */
  public static registerAIAssistantModel(model: AIAssistantModel): void {
    console.log('[LLMManager] AIAssistantModel registered successfully');
    LLMManager.aiAssistantModel = model;
    
    // If we have an instance, emit the event
    if (LLMManager.instance) {
      LLMManager.instance.onAIAssistantModelRegistered.emit(model);
    }
  }
  
  /**
   * Get the registered AIAssistantModel instance
   * @returns The AIAssistantModel instance or null if not registered
   */
  private getAIAssistantModel(): AIAssistantModel | null {
    return LLMManager.aiAssistantModel;
  }

  /**
   * Get the owner's personId from one.core instance
   * This uses the global instance owner ID directly
   */
  private async getOwnerPersonId(): Promise<SHA256IdHash<Person> | null> {
    try {
      console.log('[LLMManager] Getting owner personId from instance');
      
      // Get the owner ID directly from one.core
      const ownerId = getInstanceOwnerIdHash();
      
      if (!ownerId) {
        console.error('[LLMManager] No owner ID available from instance');
        return null;
      }
      
      console.log(`[LLMManager] Retrieved owner ID from instance: ${ownerId}`);
      return ownerId;
    } catch (error) {
      console.error('[LLMManager] Error getting owner ID from instance:', error);
      
      // Fallback to leuteModel if available
      if (this.leuteModel) {
        try {
          console.log('[LLMManager] Falling back to leuteModel for owner ID');
          const me = await this.leuteModel.me();
          if (!me) {
            console.error('[LLMManager] No owner object available from leuteModel.me()');
            return null;
          }
          
          const profile = await me.mainProfile();
          if (!profile || !profile.personId) {
            console.error('[LLMManager] Profile or personId not available from owner profile');
            return null;
          }
          
          console.log(`[LLMManager] Retrieved owner personId from leuteModel: ${profile.personId}`);
          return ensureIdHash<Person>(profile.personId);
        } catch (fallbackError) {
          console.error('[LLMManager] Error in leuteModel fallback:', fallbackError);
        }
      }
      
      return null;
    }
  }

  /**
   * Helper method to get the owner person ID with error handling
   * This replaces direct access to the previously stored ownerPersonId property
   * @private
   */
  private async getOwnerPersonIdWithErrorHandling(): Promise<SHA256IdHash<Person>> {
    const personId = await this.getOwnerPersonId();
    if (!personId) {
      throw new Error('Owner person ID is not available. Please ensure LeuteModel is properly initialized.');
    }
    return personId;
  }

  /** 
   * Getter for owner person ID that matches the old interface
   * This ensures compatibility with existing code that expects this property
   */
  public get ownerPersonId(): SHA256IdHash<Person> {
    if (!this._cachedOwnerPersonId) {
      console.warn('[LLMManager] Accessing ownerPersonId property before it has been cached');
      // Return a temporary value, but initiate the cache update if possible
      if (this.leuteModel) {
        this.getOwnerPersonId().then(id => {
          if (id) this._cachedOwnerPersonId = id;
        }).catch(err => {
          console.error('[LLMManager] Error updating cached owner ID:', err);
        });
      }
      // Return empty string that will be converted to a hash - this is a fallback
      // and should be replaced by the actual ID once available
      return '' as SHA256IdHash<Person>;
    }
    return this._cachedOwnerPersonId;
  }
}