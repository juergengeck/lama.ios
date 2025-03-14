/**
 * AI Assistant Model
 * 
 * This model manages AI assistants as contacts with LLM descriptors.
 */

import { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person, BLOB } from '@refinio/one.core/lib/recipes.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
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
  addContactToList,
  saveLeuteState
} from '../utils/contactUtils';
import type { AppModel } from './AppModel';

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
 * Creates a Someone object with a profile for a given Person.
 * 
 * This function follows the proper sequence for Refinio ONE objects:
 * 1. Check if Someone already exists for the Person
 * 2. Create a Profile for the Person with direct objects (not hashes)
 * 3. Create a Someone object and link it to the Profile
 * 4. Add the Someone to contacts 
 * 5. Save the LeuteModel state to persist changes
 * 
 * @param leuteModel - The LeuteModel instance
 * @param personId - The ID of the person
 * @param logFn - Optional logging function
 * @param options - Optional configuration options
 * @param appModel - Optional AppModel instance
 * @returns The Someone object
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
  // Simple error wrapper to reduce code redundancy
  const handleError = (msg: string, error?: any) => {
    const errorMsg = `${msg}: ${error instanceof Error ? error.message : String(error)}`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  };
  
  logFn(`[createSomeoneWithProfile] Starting for Person ID: ${personId}`);
  
  // STEP 1: Check if Someone already exists
    const existingSomeone = await leuteModel.getSomeone(personId);
    if (existingSomeone) {
    logFn(`[createSomeoneWithProfile] Someone already exists for Person ${personId}`);
    return existingSomeone;
    }
    
  try {
    // STEP 2: Create Profile
    logFn(`[createSomeoneWithProfile] Creating Profile for Person ${personId}`);
    
    // Create Profile
    const profile = await (ProfileModel as any).constructWithNewProfile(
      personId,
    await leuteModel.myMainIdentity(),
      'default'
    );
  
    // Set up profile data with direct objects, not hashes
    profile.data = profile.data || {};
    profile.personDescriptions = profile.personDescriptions || [];
    profile.communicationEndpoints = profile.communicationEndpoints || [];
    
    // Add avatar if provided
    if (options?.avatarUrl) {
      profile.data.avatarUrl = options.avatarUrl;
    }
    
    // Add display name if provided - directly as an object, not a hash
    if (options?.displayName) {
      profile.personDescriptions.push({
        $type$: 'PersonName',
        name: options.displayName
      });
      logFn(`[createSomeoneWithProfile] Added PersonName to profile`);
    }
    
    // IMPORTANT: Verify profile has actual content before saving
    const hasPersonDescriptions = Array.isArray(profile.personDescriptions) && 
                                profile.personDescriptions.length > 0;
    
    const hasCommunicationEndpoints = Array.isArray(profile.communicationEndpoints) && 
                                     profile.communicationEndpoints.length > 0;
    
    const hasData = profile.data && Object.keys(profile.data).length > 0;
    
    if (!hasPersonDescriptions && !hasCommunicationEndpoints && !hasData) {
      const errorMsg = `Cannot save empty profile object with ID: ${profile.idHash} - no descriptions, endpoints, or data found`;
      logFn(`[createSomeoneWithProfile] CRITICAL ERROR: ${errorMsg}`);
      throw new Error(errorMsg);
    }
    
    // Save profile
    await profile.saveAndLoad?.() || storeVersionedObject(profile);
    
    // STEP 3: Create Someone and link to Profile
    logFn(`[createSomeoneWithProfile] Creating Someone for Person ${personId}`);
    
    // Create Someone
    const someone = await (SomeoneModel as any).constructWithNewSomeone(
    personId.toString(), 
      profile.idHash
    );
  
    // Add Person ID to identities if needed
  if (typeof someone.addIdentity === 'function') {
    const identities = someone.identities ? someone.identities() : [];
    if (!identities.includes(personId)) {
      await someone.addIdentity(personId);
        await someone.saveAndLoad?.() || storeVersionedObject(someone);
        logFn(`[createSomeoneWithProfile] Added Person ID to Someone's identities`);
      }
    }
    
    // STEP 4: Add to contacts
    logFn(`[createSomeoneWithProfile] Adding Someone to contacts`);
    
    // Use utility function to add contact to list
    await addContactToList(leuteModel, personId, someone.idHash, appModel);
    
    // STEP 5: Save LeuteModel state to persist changes
    await saveLeuteState(leuteModel, appModel);
  
    logFn(`[createSomeoneWithProfile] Successfully created Someone for Person ${personId}`);
    return someone;
  } catch (error) {
    handleError(`[createSomeoneWithProfile] Failed to create Someone for Person ${personId}`, error);
    // This return is never reached but keeps TypeScript happy
    throw error;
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
  
  /**
   * Constructor for AIAssistantModel
   * 
   * @param leuteModel - The LeuteModel instance
   * @param ownerPersonId - The owner's person ID
   * @param profileId - The owner's profile ID
   */
  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any
  ) {
    this.leuteModel = leuteModel;
    this._ownerPersonId = ownerPersonId;
    this._profileId = profileId;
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
   * Create an AI contact with the specified display name and metadata
   *
   * @param options - Contact creation options
   * @param appModel - Optional AppModel reference
   * @returns The newly created contact information
   */
  async createAIContact(
    options: {
      displayName: string;
      email?: string;
      avatarUrl?: string;
      personId?: SHA256IdHash<Person>;
      llmData?: {
        name?: string;
        type?: string;
        provider?: string;
        parameters?: any;
        filename?: string;
      };
    }, 
    appModel?: AppModel
  ): Promise<{
    personId: SHA256IdHash<Person>;
    someoneId: string;
    profileId: string;
  }> {
    console.log(`[AIAssistantModel] Creating AI contact: ${options.displayName}`);
    
    try {
      // Generate email if not provided
      const finalEmail = options.email || this.generateModelEmail(options.displayName);
      
      // Prepare LLM data with defaults
      const llmData = {
        name: options.llmData?.name || options.displayName,
        type: options.llmData?.type || 'ai-assistant',
        provider: options.llmData?.provider || 'lama',
        parameters: options.llmData?.parameters || {
          temperature: 0.7,
          maxTokens: 2048,
          threads: 4
        },
        filename: options.llmData?.filename || `${options.displayName.toLowerCase().replace(/\s+/g, '-')}.gguf`
      };
      
      // Use the consolidated createContact function
      const result = await createContact(
        this.leuteModel,
        {
          email: finalEmail,
          displayName: options.displayName,
          avatarUrl: options.avatarUrl,
          llmData: llmData
        },
        appModel
      );
      
      console.log(`[AIAssistantModel] Successfully created AI contact: ${options.displayName}`);
      return result;
    } catch (error) {
      const errorMsg = `Failed to create AI contact: ${error instanceof Error ? error.message : String(error)}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }
  }

  /**
   * Generate a standardized email for an AI model based on its display name
   * 
   * @param displayName - The display name of the AI model
   * @returns A standardized email address
   */
  private generateModelEmail(displayName: string): string {
    // Remove special characters and spaces, convert to lowercase
    const sanitizedName = displayName.toLowerCase().replace(/[^a-z0-9]/g, '');
    return `${sanitizedName}@ai.assistant`;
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
          const profile = await contact.mainProfile();
          
          if (!profile) {
            console.log(`[AIAssistantModel] Contact ${contact.idHash} has no profile`);
            continue;
          }
          
          // Check if this is an AI profile using the async method for accuracy
          // Pass 'this' as the AIAssistantModel instance to use the class implementation
          if (await this.isAIContact(contact.personId)) {
            console.log(`[AIAssistantModel] Found AI contact: ${profile.displayName || 'Unknown'}`);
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
   * Check if a person ID corresponds to an AI contact
   * 
   * @param personId - The person ID to check
   * @returns True if the person is an AI contact, false otherwise
   */
  async isAIContact(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      // Get the Someone for the person
      const someone = await this.leuteModel.getSomeone(personId);
      if (!someone) {
        return false;
      }
      
      // Get the profile and check if it's an AI profile
      const profile = await someone.mainProfile();
      if (!profile) {
        return false;
      }
      
      return this.isAIProfile(profile);
    } catch (error) {
      console.warn(`[AIAssistantModel] Error checking if ${personId} is an AI contact:`, error);
      return false;
    }
  }

  /**
   * Check if a profile belongs to an AI/LLM
   * 
   * This is the core implementation that determines if a profile
   * is an AI/LLM based on various indicators.
   * 
   * @param profile - The profile to check
   * @returns True if the profile is for an AI/LLM, false otherwise
   */
  isAIProfile(profile: ProfileModel): boolean {
    // No profile, not an AI
    if (!profile) {
    return false;
  }

    // Check for AI flag in profile data
    if (profile.data && profile.data.ai === true) {
      return true;
    }
    
    // Check for AI/LLM objects in person descriptions
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      // Check for AIPersonDescription type
      const hasAIDescription = profile.personDescriptions.some(
        desc => desc && (desc.$type$ === 'AIPersonDescription' || (desc.ai === true && desc.llm))
      );
      
      if (hasAIDescription) {
      return true;
    }
    
      // Check for LLM object directly
      const hasLLM = profile.personDescriptions.some(
        desc => desc && desc.$type$ === 'LLM'
      );
      
      if (hasLLM) {
        return true;
      }
    }
    
    // Check email patterns associated with AI models
    if (profile.communicationEndpoints && Array.isArray(profile.communicationEndpoints)) {
      const hasAIEmail = profile.communicationEndpoints.some(endpoint => {
        if (endpoint && endpoint.$type$ === 'Email' && endpoint.email) {
          const email = endpoint.email.toLowerCase();
          return email.endsWith('@ai.assistant') || 
                 email.endsWith('@ai.model') || 
                 email.includes('assistant') || 
                 email.includes('model') || 
                 email.includes('ai-');
        }
        return false;
      });
      
      if (hasAIEmail) {
      return true;
      }
    }
    
    // Not detected as AI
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
}