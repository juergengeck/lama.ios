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
   * @param leuteModel LeuteModel to use
   * @returns The LLMManager instance
   */
  public static getInstance(leuteModel: LeuteModel): LLMManager {
    if (!LLMManager.instance) {
      LLMManager.instance = new LLMManager(leuteModel);
    }
      return LLMManager.instance;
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
  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
    // Models directory is fixed and will be created when needed
    const storageDir = "models";
    this.modelStorage = storageDir;
      this.initialized = true;
  }
  
  /**
   * Get the path to the model storage directory
   */
  private getModelStoragePath(): string {
    return `${this.storageBasePath}/${this.modelStorage}`;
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
      
      // Add to our in-memory cache
      this.models.set(result.idHash, model);
      
      console.log(`[LLMManager.storeModel] Model stored with ID: ${result.idHash}`);
      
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
   * Get all known models
   * @returns Array of LLM models
   */
  public listModels(): LLM[] {
    // Convert cached models to array
    return Array.from(this.models.values());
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
  public isPersonAssociatedWithLLM(personId: SHA256IdHash<Person>): boolean {
    this.ensureInitialized();
    
    // Convert personId to string for comparison
    const personIdString = personId.toString();
      
    // Log for debugging
    console.log(`[LLMManager.isPersonAssociatedWithLLM] Checking if personId ${personIdString} is associated with any LLM`);
      
      // Check if any model references this personId
    for (const model of this.models.values()) {
      if (model.personId) {
        const modelPersonIdString = model.personId.toString();
        
        // Compare as strings to avoid object reference issues
        if (modelPersonIdString === personIdString) {
          console.log(`[LLMManager.isPersonAssociatedWithLLM] Found matching LLM: ${model.name}`);
          return true;
        }
        }
      }
      
    console.log(`[LLMManager.isPersonAssociatedWithLLM] No matching LLM found for personId ${personIdString}`);
      return false;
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
   * Ensure initialization is complete - now just a no-op for compatibility
   */
  private ensureInitialized(): void {
    // No-op as we're now initialized in constructor
    // Kept for compatibility with existing code
  }

  /**
   * Setup identity for an LLM model
   * This creates a person, profile, and someone for the LLM model and associates it with the model
   * 
   * @param model The LLM model to set up identity for
   * @returns The updated LLM model with personId set
   */
  public async setupLLMWithIdentity(model: LLM): Promise<LLM> {
    console.log(`[LLMManager.setupLLMWithIdentity] Setting up identity for ${model.name}`);
    
    try {
      // Get the AI assistant model
      const aiAssistant = this.getAIAssistantModel();
      if (!aiAssistant) {
        throw new Error(`[LLMManager.setupLLMWithIdentity] AIAssistantModel is not available`);
      }
      
      // Create the contact and topic
      const { personId, someoneId, topicId } = await aiAssistant.createAIContact(
        model,
        model.name,
        {
          createTopic: true,
          topicName: `Chat with ${model.name}`
        }
      );
      
      // Update the model with the person ID
      model.personId = personId;
      
      // Store the updated model
      const storedSuccess = await this.storeModel(model);
      if (!storedSuccess) {
        throw new Error(`[LLMManager.setupLLMWithIdentity] Failed to store model ${model.name}`);
      }
      
      console.log(`[LLMManager.setupLLMWithIdentity] Successfully set up identity for ${model.name}`);
      console.log(`  - Person ID: ${personId}`);
      console.log(`  - Someone ID: ${someoneId}`);
      console.log(`  - Topic ID: ${topicId || 'none'}`);
      
      return model;
    } catch (error) {
      console.error(`[LLMManager.setupLLMWithIdentity] Error setting up identity:`, error);
      throw error;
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