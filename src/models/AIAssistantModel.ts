import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM } from '../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { LLM } from '../types/llm';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';

export default class AIAssistantModel {
  private leuteModel: LeuteModel;
  private _ownerPersonId: SHA256IdHash<Person>;
  private _profileId: SHA256IdHash<Profile>;
  private appModel?: any;

  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any,
    appModel?: any
  ) {
    this.leuteModel = leuteModel;
    this._ownerPersonId = ownerPersonId;
    this._profileId = profileId;
    this.appModel = appModel;
    
    // Initialize event listeners
    this.initialize().catch(error => {
      console.error('[AIAssistantModel] Error during initialization:', error);
    });
  }

  /**
   * Get the owner person ID
   */
  get ownerPersonId(): SHA256IdHash<Person> {
    return this._ownerPersonId;
  }

  /**
   * Get the profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this._profileId;
  }

  /**
   * Create an AI contact, or associate an existing contact with an LLM
   * 
   * @param email - Email address or object with model information
   * @param llmData - Optional LLM data to associate with the contact
   * @returns Object containing personId and someoneId
   */
  async createAIContact(
    email: string | {
      email: string;
      displayName?: string;
      llmData?: any;
    },
      llmData?: {
      name: string;
      provider?: string;
      type?: string;
      model?: string;
      modelName?: string;
      [key: string]: any;
    }
  ): Promise<{ personId: SHA256IdHash<Person>; someoneId: SHA256IdHash<Someone> }> {
    // Process arguments
    let modelName: string;
    let metadata: any = {};
    
    if (typeof email === 'string') {
      modelName = email;
      metadata = llmData || {};
    } else {
      if (!email.email) {
        throw new Error('Email/model name is required when using object parameter');
      }
      modelName = email.displayName || email.email;
      metadata = email.llmData || llmData || {};
    }
    
    // Create a minimal LLM object with the required information
    const llmObj: LLM = {
      $type$: 'LLM',
      name: modelName,
      filename: metadata.model || modelName,
      modelType: metadata.type || 'unknown',
      provider: metadata.provider || 'lama',
      created: Date.now(),
      modified: Date.now(),
      createdAt: new Date().toISOString(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      size: 0,
      capabilities: ['chat', 'inference'],
      lastInitialized: Date.now(),
      parameters: {
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4
      },
      deleted: false,
      active: true,
      creator: 'system'
    };
    
    // Use the canonical function to create the contact
    console.log(`[AIAssistantModel.createAIContact] Using canonical createContactForLLM for ${modelName}`);
    const result = await createContactForLLM(llmObj, this.leuteModel);
    
    return {
      personId: result.personId,
      someoneId: result.someoneId as SHA256IdHash<Someone>
    };
  }

  /**
   * Initialize the model - connect to LLMManager events
   */
  async initialize(): Promise<void> {
      if (this.appModel) {
        const modelManager = this.appModel.getModelManager();
        if (modelManager) {
        console.log('[AIAssistantModel] Connecting to LLMManager events');
        
        // Subscribe to model imported events to create contacts automatically
        modelManager.onModelImported.listen(async (model: LLM) => {
          console.log(`[AIAssistantModel] Model imported: ${model.name}`, {
            modelDetails: {
              name: model.name,
              type: model.modelType,
              filename: model.filename,
              existingPersonId: model.personId || 'none'
            }
          });
          
          try {
            // If the model already has a personId, don't create a new contact
            if (model.personId) {
              console.log(`[AIAssistantModel] Model ${model.name} already has personId ${model.personId}, skipping contact creation`);
              return;
            }
            
            // Get the canonical Person ID for this model
            const personId = await getPersonIdForLLM(model);
            console.log(`[AIAssistantModel] Got canonical Person ID for ${model.name}: ${personId}`);
            
            // Check if a Someone already exists for this Person
            try {
              const existingSomeone = await this.leuteModel.getSomeone(personId);
              if (existingSomeone) {
                console.log(`[AIAssistantModel] Found existing Someone for ${model.name}`);
                
                // Update the model with the person ID
                model.personId = personId;
                await modelManager.storeModel(model);
                
                console.log(`[AIAssistantModel] Updated model ${model.name} with personId ${personId}`);
                return;
              }
            } catch (error) {
              console.log(`[AIAssistantModel] No existing Someone for ${model.name}, creating new contact`);
            }
            
            // Create a contact for this model using the canonical function
            console.log(`[AIAssistantModel] Creating contact for model: ${model.name}`);
            const result = await createContactForLLM(model, this.leuteModel);
            
            // Update the model with the person ID
            if (result && result.personId) {
              console.log(`[AIAssistantModel] Updating ${model.name} with personId: ${result.personId}`);
              model.personId = result.personId;
              await modelManager.storeModel(model);
            } else {
              console.warn(`[AIAssistantModel] Failed to create contact for ${model.name}`);
            }
          } catch (error: unknown) {
            console.error(`[AIAssistantModel] Error creating contact for imported model:`, {
              modelName: model.name,
              error: error instanceof Error ? error.toString() : String(error),
              stack: error instanceof Error ? error.stack : 'No stack trace'
            });
          }
        });
        
        console.log('[AIAssistantModel] Successfully connected to LLMManager events');
      }
    }
  }

  /**
   * Deduplicate contacts - handled by proper Person/Someone creation, no special code needed
   */
  async deduplicateContacts(options: { 
    logResults?: boolean; 
    fixDuplicates?: boolean;
  } = {}): Promise<number> {
    console.log('[AIAssistantModel] Contact deduplication not needed - using content addressing');
    return 0; // No duplicates to remove
  }

  /**
   * Check if a person ID belongs to an AI contact
   * 
   * In Refinio ONE architecture, the only canonical way to determine if a Person
   * is an AI is to check if their personId is referenced by an LLM object.
   * 
   * @param personId - The person ID to check
   * @returns True if the person is an AI contact, false otherwise
   */
  async isAIContact(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      console.log(`[AIAssistantModel] Checking if person ID ${personId} is an AI contact`);
      
      // Check if we have a proper reference to appModel
      if (!this.appModel) {
        console.log(`[AIAssistantModel] No AppModel available, trying to use global instance`);
        
        // Try to get the global AppModel instance if available
        try {
          // Get global from React Native specific API
          const appModelGlobal = (globalThis as any).__APP_MODEL_INSTANCE__;
          if (appModelGlobal) {
            console.log(`[AIAssistantModel] Found global AppModel instance`);
            this.appModel = appModelGlobal; // Cache it for future use
          }
        } catch (e) {
          console.log(`[AIAssistantModel] Could not get global AppModel:`, e);
        }
        
        // Still no appModel? Return false
        if (!this.appModel) {
          console.log(`[AIAssistantModel] No AppModel available to get LLMManager`);
          return false;
        }
      }
      
      try {
        // Try to get model manager
        const modelManager = this.appModel.getModelManager();
        if (!modelManager) {
          console.log(`[AIAssistantModel] LLMManager not available`);
          return false;
        }
        
        // Get all models and check if any reference this person ID
        const models = await modelManager.listModels();
        
        // Log the models for debugging
        console.log(`[AIAssistantModel] Found ${models.length} models to check`);
        for (const model of models) {
          console.log(`[AIAssistantModel] Model ${model.name} has personId ${model.personId || 'undefined'}`);
        }
        
        const isAI = models.some((model: LLM) => model.personId === personId);
        
        console.log(`[AIAssistantModel] Person ID ${personId} is${isAI ? '' : ' not'} an AI contact`);
        return isAI;
      } catch (error) {
        console.error(`[AIAssistantModel] Error accessing model manager:`, error);
        return false;
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if person ID ${personId} is an AI contact:`, error);
      return false;
    }
  }

  /**
   * Shutdown the model - clean up resources and event listeners
   */
  async shutdown(): Promise<void> {
    console.log('[AIAssistantModel] Shutting down');
    
    // Nothing to clean up at this time, but we need to implement the method
    // for compatibility with the AppModel expectations
  }
}