/**
 * AI Assistant Model
 * 
 * This model manages AI assistants as contacts with LLM descriptors.
 */

import { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person, BLOB } from '@refinio/one.core/lib/recipes.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { TopicModel } from '../types/models';
import { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '../types/models';
import type { ChannelManager, TopicRoom } from '../types/models';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { LLM } from '../types/llm';

import {
  createContact,
  getPersonIdByEmail,
  saveLeuteState,
  inspectProfileRelatedObjects,
  type CreateContactResult
} from '../utils/contactUtils';
import type { AppModel } from './AppModel';

// Helper type for internal use only - not exposed in the component interface
interface SomeoneModelWithMethods extends SomeoneModel {
  getMainProfileDisplayName(): Promise<string>;
  mainProfile(): Promise<ProfileModel>;
  profiles(): Promise<ProfileModel[]>;
  leuteModel?: any;
  personId: SHA256IdHash<Person>;
}

// Define AIAssistantTopic interface
interface AIAssistantTopic extends Topic {
  type: 'ai-assistant';
  metadata: {
    model: string;
    provider: string;
    temperature: number;
    maxTokens: number;
  };
}

/**
 * Interface for LLM model data needed for AI contact creation
 */
export interface AIModelData {
  provider: string;
  model: string;
  description?: string;
  contextSize?: number;
  trainingCutoff?: string;
}

/**
 * Interface for a Person Description object
 */
export interface AIPersonDescription {
  $type$: string;
  [key: string]: any;
}

/**
 * Interface for simplified LLM object 
 * (distinct from the imported LLM type)
 */
export interface AIModelInfo {
  $type$: string;
  provider: string;
  model: string;
  modelDescription: string;
  contextSize?: number;
  trainingCutoff?: string;
}

/**
 * Maps LLM data to a PersonDescription object for AI contacts
 * 
 * This function creates a standardized person description for AI/LLM contacts
 * with consistent formatting and properties. It handles required and optional
 * fields and ensures the result is compatible with the one.core object model.
 * 
 * @param llmData - The LLM model data
 * @returns A PersonDescription object for an AI contact
 */
export function mapToAIPersonDescription(llmData: AIModelData): AIPersonDescription {
  // Create the LLM object with required fields
  const llm: AIModelInfo = {
    $type$: 'LLM',
    provider: llmData.provider || 'unknown',
    model: llmData.model || 'unknown',
    modelDescription: llmData.description || ''
  };
  
  // Add optional fields if provided
  if (llmData.contextSize) {
    llm.contextSize = llmData.contextSize;
  }
  
  if (llmData.trainingCutoff) {
    llm.trainingCutoff = llmData.trainingCutoff;
  }
  
  // Create and return the complete person description
  return {
    $type$: 'AIPersonDescription',
    ai: true,
    llm
  };
}

/**
 * Create a new Someone with a profile for the specified person
 * 
 * @param leuteModel The leute model
 * @param personId The person ID to create a Someone for
 * @param logFn Optional logging function
 * @param options Optional display name and avatar URL
 * @param appModel Optional app model
 * @returns The created Someone
 */
export async function createSomeoneWithProfile(
  leuteModel: LeuteModel, 
  personId: SHA256IdHash<Person>,
  logFn: (message: string) => void = console.log,
  options?: {
    displayName?: string;
    avatarUrl?: string;
  },
  appModel?: AppModel
): Promise<SomeoneModel> {
  const logPrefix = '[createSomeoneWithProfile]';
  logFn(`${logPrefix} Starting to create Someone for Person ${personId}`);
  
  const handleError = (msg: string, error?: any) => {
    const errorMsg = `${logPrefix} ${msg}: ${error ? (error.message || error) : 'unknown error'}`;
    logFn(errorMsg);
    throw new Error(errorMsg);
  };
  
  try {
    // First, get the leute model
    if (!leuteModel) {
      handleError('LeuteModel is required but was null or undefined');
    }
    
    // Step 1: Create the Someone object
    logFn(`${logPrefix} Creating Someone for Person ${personId}`);
    let someone;
    
    try {
      if (typeof (SomeoneModel as any).constructWithNewSomeone === 'function') {
        someone = await (SomeoneModel as any).constructWithNewSomeone(personId);
        logFn(`${logPrefix} Created Someone using constructWithNewSomeone for Person ${personId}`);
      } else if (typeof (SomeoneModel as any).constructFromLatestVersion === 'function') {
        someone = await (SomeoneModel as any).constructFromLatestVersion(personId);
        logFn(`${logPrefix} Created Someone using constructFromLatestVersion for Person ${personId}`);
      } else {
        someone = new (SomeoneModel as any)(personId);
        logFn(`${logPrefix} Created Someone using constructor for Person ${personId}`);
      }
    } catch (error) {
      handleError(`Failed to create Someone for Person ${personId}`, error);
    }
    
    // Step 2: Create a profile for the Someone
    logFn(`${logPrefix} Creating profile for Someone with ID ${someone.idHash}`);
    let profile;
    
    try {
      if (typeof someone.createProfile === 'function') {
        profile = await someone.createProfile('default-profile', personId, await leuteModel.myMainIdentity());
        logFn(`${logPrefix} Created profile using createProfile for Someone ${someone.idHash}`);
      } else if (typeof ProfileModel.constructWithNewProfile === 'function') {
        profile = await ProfileModel.constructWithNewProfile(
          personId,
          await leuteModel.myMainIdentity(),
          'default-profile'
        );
        logFn(`${logPrefix} Created profile using constructWithNewProfile for Person ${personId}`);
      } else {
        handleError('Could not find a method to create a profile');
      }
    } catch (error) {
      handleError(`Failed to create profile for Someone ${someone.idHash}`, error);
    }
    
    // Step 3: Add the Someone to the contacts list
    logFn(`${logPrefix} Adding Someone ${someone.idHash} to contacts`);
    try {
      await leuteModel.addSomeoneElse(someone.idHash);
      logFn(`${logPrefix} Added Someone ${someone.idHash} to contacts successfully`);
    } catch (error) {
      handleError(`Failed to add Someone ${someone.idHash} to contacts`, error);
    }
    
    // No longer need this as we're adding the contact directly to contacts above
    // await addContactToList(leuteModel, personId, someone.idHash, appModel);
    
    // Return the Someone
    return someone;
  } catch (error) {
    handleError('Unexpected error in createSomeoneWithProfile', error);
    throw error; // This will never be reached but TypeScript requires it
  }
}

/**
 * AI Assistant Model class
 * 
 * Manages AI assistants and integrates with LLM models
 */
export default class AIAssistantModel {
  private leuteModel: LeuteModel;
  private _ownerPersonId: SHA256IdHash<Person>;
  private _profileId: SHA256IdHash<Profile>;
  private model: LLM | null = null;
  private llamaInstance: any = null;
  private appModel?: AppModel;
  
  /**
   * Constructor for AIAssistantModel
   * 
   * @param leuteModel - The LeuteModel instance
   * @param ownerPersonId - The owner's person ID
   * @param profileId - The owner's profile ID
   * @param appModel - Optional app model
   */
  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any,
    appModel?: AppModel
  ) {
    console.log('[AIAssistantModel] Creating new AIAssistantModel instance');
    this.leuteModel = leuteModel;
    this._ownerPersonId = ownerPersonId;
    this._profileId = profileId;
    
    // Store appModel reference for access to LLMManager
    if (appModel) {
      console.log('[AIAssistantModel] AppModel provided, will be able to use LLMManager');
      this.appModel = appModel;
    }
  }
  
  /**
   * Initialize the AI Assistant Model
   * 
   * @param channelManager - Channel manager for topic handling
   */
  async initialize(channelManager: ChannelManager): Promise<void> {
    console.log('[AIAssistantModel] Initializing');
    
    // No need to store or bind the channelManager
  }

  /**
   * Get the owner's personId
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
   * Creates an AI contact with the specified email and LLM data
   * 
   * @param email - The email address for the AI contact or an object containing email and other data
   * @param llmData - Optional LLM data to associate with the contact
   * @returns The created contact information
   */
  async createAIContact(
    email: string | {
      displayName?: string;
      email: string;
      llmData?: {
        name?: string;
        type?: string;
        provider?: string;
        model?: string;
        parameters?: string[];
      }
    },
    llmDataOrAppModel?: {
      name?: string;
      modelName?: string;
      provider?: string;
      type?: string;
      model?: string;
      parameters?: string[];
    } | any
  ): Promise<{ personId: SHA256IdHash<Person>; someoneId: SHA256IdHash<Someone> }> {
    console.log('[AIAssistantModel] Creating AI contact with input:', email);
    
    // Handle both string and object formats for email parameter
    let emailString: string;
    let llmData: any;
    
    if (typeof email === 'string') {
      // Old format: email is a string, llmData is the second parameter
      emailString = email;
      llmData = llmDataOrAppModel;
    } else {
      // New format: email is an object with email, displayName, and llmData
      emailString = email.email;
      llmData = email.llmData;
      
      // Log for clarity
      console.log(`[AIAssistantModel] Using email: ${emailString} from object parameter`);
    }
    
    // Ensure email follows the recommended format for AI contacts
    if (emailString.includes('@lama.ai')) {
      // Convert @lama.ai to @llama.local as per guidelines
      emailString = emailString.replace('@lama.ai', '@llama.local');
      console.log(`[AIAssistantModel] Reformatted email to follow standards: ${emailString}`);
    }
    
    try {
      // Check if a Person with this email already exists
      const existingId = await getPersonIdByEmail(emailString);
      
      if (existingId) {
        console.log('[AIAssistantModel] Person already exists with ID:', existingId);
        
        // Get the Someone for this Person
        const someone = await this.leuteModel.getSomeone(existingId as SHA256IdHash<Person>);
        
        if (someone) {
          console.log('[AIAssistantModel] Someone already exists with ID:', someone.idHash);
          return {
            personId: existingId as SHA256IdHash<Person>,
            someoneId: someone.idHash as SHA256IdHash<Someone>
          };
        }
        
        // Person exists but Someone doesn't - create Someone
        console.log('[AIAssistantModel] Person exists but Someone does not, creating Someone...');
      }
      
      // Properly structure the LLM data with required fields for ONE system
      // This maps the input data to the exact structure required by the ONE object system
      const structuredLlmData = {
        // Required fields that must be present for a valid LLM object
        // The LLM interface uses 'name' as the primary identifier
        name: llmData?.model || llmData?.modelName || llmData?.name, 
        provider: llmData?.provider || 'Unknown',
        // Include other fields that might be present in the input
        type: llmData?.type || 'local',
        // Optional parameters that might be needed by the system
        parameters: llmData?.parameters || ['temperature', 'maxTokens']
      };
      
      // Log the exact data structure to verify it's correct
      console.log('[AIAssistantModel] Structured LLM data:', structuredLlmData);
      console.log('[AIAssistantModel] Structured LLM data has name field:', !!structuredLlmData.name);
      
      if (!structuredLlmData.name) {
        // Fail fast if essential fields are missing
        const error = new Error('Cannot create AI contact: LLM data is missing required name field');
        console.error('[AIAssistantModel] LLM data validation error:', error);
        throw error;
      }
      
      // Create the contact with the AI flag and properly structured LLM data
      const result = await createContact(
        emailString,
        this.leuteModel,
        {
          isAI: true,
          displayName: typeof email === 'object' ? email.displayName : undefined,
          llmData: structuredLlmData
        },
        this.appModel // Pass appModel to ensure proper access to LLMManager
      );
      
      console.log('[AIAssistantModel] Contact created successfully:', {
        personId: result.personId,
        someoneId: result.someoneId
      });
      
      // Verify the Someone was created and can be retrieved
      const someone = await this.leuteModel.getSomeone(result.personId as SHA256IdHash<Person>);
      
      if (!someone) {
        console.error('[AIAssistantModel] Failed to retrieve created Someone');
        throw new Error('Failed to retrieve created Someone');
      }
      
      console.log('[AIAssistantModel] Successfully verified Someone retrieval:', someone.idHash);
      
      return {
        personId: result.personId as SHA256IdHash<Person>,
        someoneId: someone.idHash as SHA256IdHash<Someone>
      };
    } catch (error) {
      console.error('[AIAssistantModel] Error creating AI contact:', error);
      throw error;
    }
  }

  /**
   * Retrieves all AI contacts from the contacts list
   * 
   * @returns Array of AI contacts as SomeoneModel objects
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    try {
      console.log('[AIAssistantModel] Getting AI contacts');
      
      // Get all contacts from leuteModel
      const allContacts = await this.leuteModel.others();
      console.log(`[AIAssistantModel] Total contacts: ${allContacts.length}`);
      
      if (!allContacts || allContacts.length === 0) {
        console.log('[AIAssistantModel] No contacts found');
        return [];
      }
      
      // Filter contacts to find AI contacts
      const aiContacts: SomeoneModel[] = [];
      
      for (const contact of allContacts) {
        try {
          // Get the profile for this contact
          const profile = await (contact as SomeoneModelWithMethods).mainProfile();
          
          if (!profile) {
            console.log(`[AIAssistantModel] Contact ${contact.idHash} has no profile`);
            continue;
          }
          
          // Check if this is an AI profile using the async method for accuracy
          // Pass 'this' as the AIAssistantModel instance to use the class implementation
          if (await this.isAIContact((contact as SomeoneModelWithMethods).personId)) {
            console.log(`[AIAssistantModel] Found AI contact: ${(profile as any).displayName || 'Unknown'}`);
            aiContacts.push(contact);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Error processing contact ${contact.idHash}:`, error);
        }
      }
      
      console.log(`[AIAssistantModel] Found ${aiContacts.length} AI contacts`);
      return aiContacts;
    } catch (error) {
      console.error('[AIAssistantModel] Error getting AI contacts:', error);
      return [];
    }
  }
  
  /**
   * Check if a person ID corresponds to an AI/LLM contact
   * 
   * This is the preferred method to check if a contact is an AI,
   * as it properly checks the LLM objects that reference the person.
   * It will retry up to 3 times before throwing an error.
   * 
   * @param personId - The ID of the person to check
   * @returns True if the person is an AI, false otherwise
   * @throws Error if the operation fails after 3 attempts or if deprecated AI indicators are found
   */
  async isAIContact(personId: SHA256IdHash<Person>): Promise<boolean> {
    const maxRetries = 3;
    let attempt = 0;
    let lastError: Error | null = null;
    
    while (attempt < maxRetries) {
      attempt++;
      try {
        console.log(`[AIAssistantModel.isAIContact] Checking if ${personId} is an AI contact (attempt ${attempt}/${maxRetries})`);
        
        // First check if we have an app model to access LLMManager
        const appModel = (this as any).appModel;
        
        if (appModel?.llmManager) {
          // Use LLMManager's method to check if this person is associated with an LLM
          // This will already handle its own retries
          // We pass the personId directly, as it's a SHA256 hash string and LLMManager expects a string
          return await appModel.llmManager.isPersonAssociatedWithLLM(personId);
        }
        
        // If we don't have access to LLMManager, fall back to checking the profile
        const someone = await this.leuteModel.getSomeone(personId);
        if (!someone) {
          return false;
        }
        
        const profile = await someone.mainProfile();
        
        // This will throw an error if older style indicators are found
        // The isAIProfile method no longer returns true for backward compatibility
        this.isAIProfile(profile);
        
        // If we reach here, no old indicators were found, and we couldn't check with LLMManager
        // This is not an error, but we can't determine if it's an AI without LLMManager
        console.warn(`[AIAssistantModel.isAIContact] No LLMManager available to check if ${personId} is an AI contact`);
        return false;
      } catch (error) {
        // If this is an error about deprecated AI indicators, immediately rethrow it
        if (error instanceof Error && error.message.includes('DEPRECATED')) {
          throw error;
        }
        
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(`[AIAssistantModel.isAIContact] Error checking if ${personId} is an AI contact (attempt ${attempt}/${maxRetries}):`, error);
        
        // Only wait between retries, not after the last attempt
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 100 * attempt)); // Exponential backoff
        }
      }
    }
    
    // If we've reached this point, all attempts failed
    throw new Error(`[AIAssistantModel.isAIContact] Failed to check if person ${personId} is an AI contact after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`);
  }

  /**
   * Check if a profile belongs to an AI/LLM
   * 
   * This is the core implementation that determines if a profile
   * is an AI/LLM based on LLM references. It now throws errors when
   * encountering older style indicators to help identify and fix these bugs.
   * 
   * @param profile - The profile to check
   * @returns True if the profile is for an AI/LLM (via proper LLMManager check), false otherwise
   * @throws Error if older style AI indicators are found
   */
  isAIProfile(profile: ProfileModel): boolean {
    // No profile, not an AI
    if (!profile) {
      return false;
    }

    // ERROR: Check for AI flag in profile data - this is a bug
    const profileData = (profile as any).data;
    if (profileData && profileData.ai === true) {
      throw new Error(`[AIAssistantModel] DEPRECATED: Found profile.data.ai=true in profile ${profile.idHash}. This is a bug that needs to be fixed. LLM objects should reference Person IDs, not the other way around.`);
    }
    
    // ERROR: Check for old AI indicators in personDescriptions
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      const profileImpl = profile as any;
      
      for (let i = 0; i < profileImpl.personDescriptions.length; i++) {
        const desc = profileImpl.personDescriptions[i];
        
        // Check for AIPersonDescription or AIMarker objects
        if (typeof desc === 'object' && desc) {
          if (desc.$type$ === 'AIPersonDescription' || desc.$type$ === 'AIMarker') {
            throw new Error(`[AIAssistantModel] DEPRECATED: Found ${desc.$type$} in profile ${profile.idHash}. This is a bug that needs to be fixed. LLM objects should reference Person IDs, not the other way around.`);
          }
          
          // Check for any object with ai=true property
          if (desc.ai === true) {
            throw new Error(`[AIAssistantModel] DEPRECATED: Found object with ai=true in profile ${profile.idHash}. This is a bug that needs to be fixed. LLM objects should reference Person IDs, not the other way around.`);
          }
        }
      }
    }
    
    // At this point, no errors were thrown, and we don't perform any checks
    // This method is just a quick check, and we always prefer the async version
    // that will call LLMManager.isPersonAssociatedWithLLM
    return false;
  }
  
  /**
   * Get status information about the current model
   * 
   * @returns Status information about the model
   */
  getModelStatus() {
    try {
      // Check if we have a current model 
      const model = this.getCurrentModel();
      
      if (!model) {
  return {
          state: 'error',
          message: 'No model selected'
        };
      }
      
      // Return standard online state
      return {
        state: 'online',
        message: 'Model ready'
      };
  } catch (error) {
      return {
        state: 'error',
        message: error instanceof Error ? error.message : String(error)
      };
  }
}

/**
   * Get the current model
   */
  getCurrentModel(): LLM | null {
    return this.model;
  }
  
  /**
   * Shutdown the AI Assistant Model
   * Releases any resources and cleans up state
   */
  async shutdown(): Promise<void> {
    console.log('[AIAssistantModel] Shutting down');
    this.model = null;
    this.llamaInstance = null;
    // Any additional cleanup can go here
    console.log('[AIAssistantModel] Shutdown complete');
  }
  
  /**
   * Handle new messages in the channel
   */
  private async handleNewMessage(channelId: string, channelManager: ChannelManager): Promise<void> {
    console.log(`[AIAssistantModel.handleNewMessage] New message in channel: ${channelId}`);
    
    // Log channel content for debugging
    try {
      // Use getChannel from the passed channelManager
      const channel = await channelManager.getChannel(channelId);
      console.log(`[AIAssistantModel.handleNewMessage] Channel data:`, 
        JSON.stringify(channel, null, 2));
          } catch (error) {
      console.error(`[AIAssistantModel.handleNewMessage] Error fetching channel data:`, error);
    }
    
    // Implementation would handle new messages
    // For now, just log that we would handle a message
    console.log(`[AIAssistantModel.handleNewMessage] Would handle message in channel: ${channelId}`);
  }

  /**
   * Asynchronously check if a profile belongs to an AI/LLM by checking LLM references
   * 
   * This more complete check will query LLM objects to see if any reference
   * the profile's person ID. It will throw errors when encountering older style
   * AI indicators to help identify and fix these bugs.
   * 
   * @param profile - The profile to check
   * @returns Promise resolving to true if the profile is for an AI/LLM, false otherwise
   * @throws Error if older style AI indicators are found or if the check fails after retries
   */
  async isAIProfileAsync(profile: ProfileModel): Promise<boolean> {
    // First do the quick check - this will throw for old indicators
    this.isAIProfile(profile);
    
    // If we've reached here, no old indicators were found, proceed with LLM check
    const maxRetries = 3;
    let attempt = 0;
    let lastError: Error | null = null;
    
    while (attempt < maxRetries) {
      attempt++;
      try {
        console.log(`[AIAssistantModel.isAIProfileAsync] Checking LLM references for profile ${profile.idHash} (attempt ${attempt}/${maxRetries})`);
        
        // Get the person ID from the profile
        const personId = (profile as any).personId;
        if (!personId) {
          console.warn(`[AIAssistantModel.isAIProfileAsync] Profile ${profile.idHash} has no personId property`);
          return false;
        }
        
        // Check if we have a channelManager to query LLM objects
        // Type cast leuteModel to access channelManager
        const channelManager = (this.leuteModel as any)?.channelManager;
        if (!channelManager) {
          console.warn(`[AIAssistantModel.isAIProfileAsync] No channelManager available in leuteModel`);
          return false;
        }
        
        // Look for LLM channel
        const llmChannels = await channelManager.channels({ type: 'llm' });
        if (!llmChannels || llmChannels.length === 0) {
          console.warn(`[AIAssistantModel.isAIProfileAsync] No LLM channels found`);
          return false;
        }
        
        // Create an iterator for LLM objects
        for (const channel of llmChannels) {
          const iterator = await channelManager.objectIteratorWithType(channel.id, 'LLM');
          
          // Iterate through LLM objects to find one that references this personId
          for await (const llm of iterator) {
            if (llm?.personId === personId) {
              console.log(`[AIAssistantModel.isAIProfileAsync] Found LLM object referencing personId ${personId}`);
              return true;
            }
          }
        }
        
        // No matching LLM found
        console.log(`[AIAssistantModel.isAIProfileAsync] No LLM objects reference personId ${personId}`);
        return false;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(`[AIAssistantModel.isAIProfileAsync] Error checking LLM references (attempt ${attempt}/${maxRetries}):`, error);
        
        // Only wait between retries, not after the last attempt
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 100 * attempt)); // Exponential backoff
        }
      }
    }
    
    // If we've reached this point, all attempts failed
    throw new Error(`[AIAssistantModel.isAIProfileAsync] Failed to check LLM references after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`);
  }

  /**
   * Get all available LLM models, including those with associated contacts
   * @returns Promise<Array<LLM>> Array of LLM models with contact information
   */
  async getAvailableModels(): Promise<Array<LLM & { contactId?: string; hasContact?: boolean }>> {
    console.log('[AIAssistantModel] Getting available models');
    
    if (!this.appModel) {
      console.warn('[AIAssistantModel] No app model available');
      return [];
    }
    
    // Get all models from the LLM manager
    let models: Array<LLM & { contactId?: string; hasContact?: boolean }> = [];
    try {
      const modelManager = this.appModel.getModelManager();
      if (modelManager) {
        const llms = await modelManager.listModels();
        console.log(`[AIAssistantModel] Found ${llms.length} models from LLM manager`);
        
        // Convert to our extended type
        models = llms.map(llm => ({
          ...llm,
          contactId: undefined,
          hasContact: false
        }));
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error getting models from LLM manager:', error);
    }
    
    // Now get the contacts to match with models
    try {
      if (this.appModel.leuteModel) {
        // Get all contacts
        const contacts = await this.appModel.leuteModel.others();
        console.log(`[AIAssistantModel] Found ${contacts.length} contacts to check for AI models`);
        
        // Check each contact to see if it's associated with an AI model
        for (const contact of contacts) {
          try {
            const profile = await contact.mainProfile();
            
            if (profile && profile.descriptors && profile.descriptors.ai) {
              console.log(`[AIAssistantModel] Found AI contact: ${profile.name || contact.idHash}`);
              
              // Try to find a matching model
              const matchingModelIndex = models.findIndex(m => m.personId === profile.personId);
              
              if (matchingModelIndex >= 0) {
                // Update the model with contact information
                models[matchingModelIndex].contactId = contact.idHash;
                models[matchingModelIndex].hasContact = true;
                console.log(`[AIAssistantModel] Matched contact to model: ${models[matchingModelIndex].name}`);
              } else {
                // This is an AI contact without a matching model
                // Could potentially create a stub model here if needed
                console.log(`[AIAssistantModel] AI contact has no matching model: ${profile.name || profile.personId}`);
              }
            }
          } catch (profileError) {
            console.warn(`[AIAssistantModel] Error getting profile for contact ${contact.idHash}:`, profileError);
          }
        }
      }
    } catch (contactsError) {
      console.error('[AIAssistantModel] Error getting contacts:', contactsError);
    }
    
    console.log(`[AIAssistantModel] Returning ${models.length} models`);
    return models;
  }
}