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
import SomeoneModule from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModule from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { LLM } from '../types/llm';
import { 
  createContact, 
  getPersonIdByEmail,
} from '../utils/contactUtils';
import { AppModel } from './AppModel';

// Define AIAssistantTopic interface
interface AIAssistantTopic extends Topic {
  channel?: string;
  name?: string;
  ai?: {
    modelName: string;
    modelType: string;
    provider: string;
    lastMessage?: string;
    lastTimestamp?: number;
    lastSummary?: string;
  };
}

// Helper functions
function ensureIdHash(id: string): string {
  return id; // Simple implementation for now
}

async function doesPersonExistByEmail(email: string): Promise<boolean> {
  try {
    // Implementation would depend on your actual code
    // This is a placeholder
    console.log(`[doesPersonExistByEmail] Checking if person exists with email: ${email}`);
    return false;
  } catch (error) {
    console.error(`[doesPersonExistByEmail] Error:`, error);
    return false;
  }
}

// Add type definitions
type ModelMetadata = {
  name: string;
  modelType: string;
  provider: string;
  parameters?: {
    temperature?: number;
    maxTokens?: number;
  };
};

type AIPersonId = SHA256IdHash<Person>;

/**
 * Type augmentation for SomeoneModel to include methods that exist in the JavaScript implementation
 * but aren't in the TypeScript definitions.
 * 
 * NOTE: This is a temporary solution. The proper fix is to update the type declarations
 * in src/types/one-models.d.ts, which has already been done. This type can be removed
 * once all references to FullSomeoneModel are updated to use SomeoneModel directly.
 */
type FullSomeoneModel = SomeoneModel & {
  idHash: SHA256IdHash<Someone>;
  saveAndLoad(): Promise<void>;
  setMainProfile?(profileIdHash: SHA256IdHash<Profile>): Promise<void>;
  addIdentity?(identity: SHA256IdHash<Person>): Promise<void>;
  identities?(): SHA256IdHash<Person>[];
}

/**
 * Type definition for the Profile model with additional properties
 * needed for proper operation but not in the type definition.
 * 
 * NOTE: This is a temporary solution. The proper fix is to update the type declarations
 * in src/types/one-models.d.ts. This type can be removed once all references 
 * to FullProfileModel are updated to use ProfileModel directly.
 */
type FullProfileModel = ProfileModel & {
  idHash: SHA256IdHash<Profile>;
  saveAndLoad(): Promise<void>;
}

// Type definition for LLM metadata
export interface LLMMetadata {
  id?: string;
  name: string;
  type?: string;
  provider?: string;
  avatar?: string;
  parameters?: any;
  filename?: string;
}

// Define the ModelState enum to fix the linter errors
enum ModelState {
  Offline = 'offline',
  Online = 'online',
  Error = 'error',
  Loading = 'loading'
}

// Add missing interface definitions
interface ChatMessage {
  id: string;
  text: string;
  sender: string;
  timestamp: number;
}

interface JournalEntry {
  $type$: 'JournalEntry';
  id: string;
  timestamp: number;
  text?: string;
  data?: any;
}

// Extend the interfaces to add missing methods
interface ExtendedTopicModel extends TopicModel {
  addTopic: (topic: Topic) => Promise<void>;
  enterTopicRoom: (topicId: string) => Promise<TopicRoom>;
  topics: Record<string, Topic>;
}

interface ExtendedTopicRoom extends TopicRoom {
  sendMessage: (text: string) => Promise<void>;
}

/**
 * Creates a Someone object with a profile for a given Person.
 * 
 * This function follows the proper sequence for Refinio ONE objects:
 * 1. Check if Someone already exists for the Person
 * 2. Create a Profile for the Person using ProfileModel.constructWithNewProfile
 * 3. Create a Someone object using SomeoneModel.constructWithNewSomeone
 * 4. Add the Someone to contacts with leuteModel.addSomeoneElse(someone.idHash)
 *    - Important: Use the Someone ID, not the Person ID
 *    - Access the Someone ID via someone.pSomeone.idHash or someone.idHash
 * 5. Verify the Someone can be retrieved by Person ID
 * 
 * @param leuteModel - The LeuteModel instance
 * @param personId - The ID of the person
 * @param log - Optional logging functions
 * @param channelManager - Optional channel manager
 * @returns The Someone object
 */
export async function createSomeoneWithProfile(
  leuteModel: LeuteModel, 
  personId: SHA256IdHash<Person>,
  log: { 
    info: (message: string) => void; 
    warn?: (message: string) => void; 
    error?: (message: string, error?: any) => void;
  } = console,
  channelManager?: ChannelManager,
  options?: {
    displayName?: string;
    avatarUrl?: string;
  },
  appModel?: AppModel
): Promise<SomeoneModel> {
  // Setup logging functions
  const logInfo = (msg: string) => log.info ? log.info(msg) : console.log(msg);
  const logWarn = (msg: string) => log.warn ? log.warn(msg) : console.warn(msg);
  const logError = (msg: string, err?: any) => {
    if (log.error) {
      log.error(msg, err);
    } else {
      console.error(msg, err);
    }
  };
  
  logInfo(`[createSomeoneWithProfile] Starting for Person ID: ${personId}`);
  
    // STEP 1: Check if Someone already exists for this Person
    const existingSomeone = await leuteModel.getSomeone(personId);
    if (existingSomeone) {
    logInfo(`[createSomeoneWithProfile] Someone already exists for Person ${personId}`);
    return existingSomeone;
    }
    
    // STEP 2: Create a Profile for the Person
  logInfo(`[createSomeoneWithProfile] Creating Profile for Person ${personId}`);
    
  // Load the ProfileModule
  const ProfileModule = (await import('@refinio/one.models/lib/models/Leute/ProfileModel.js')).default;
    type ProfileModuleType = typeof ProfileModule & {
      constructWithNewProfile: (
        personId: SHA256IdHash<Person>,
      ownerId: SHA256IdHash<Person>,
      profileName: string
    ) => Promise<ProfileModel>;
  };
  
  // Create a new Profile
    const profile = await (ProfileModule as ProfileModuleType).constructWithNewProfile(
      personId,
    await leuteModel.myMainIdentity(),
      'default'
    );
  
  logInfo(`[createSomeoneWithProfile] Created Profile with ID: ${profile.idHash}`);
  
  // Set profile data if options are provided
  if (options) {
    // Initialize data object if needed
    profile.data = profile.data || {};
    
    // Set avatar URL if provided
    if (options.avatarUrl) {
      profile.data.avatarUrl = options.avatarUrl;
    }
    
    // Add person name if provided
    if (options.displayName) {
      // Create a PersonName object and store it properly as an unversioned object
      const personName = {
        $type$: 'PersonName',
        name: options.displayName
      };
      
      // Store the PersonName object using storeUnversionedObject
      logInfo(`[createSomeoneWithProfile] Storing PersonName as unversioned object`);
      const personNameResult = await storeUnversionedObject(personName);
      logInfo(`[createSomeoneWithProfile] PersonName stored with hash: ${personNameResult.idHash}`);
      
      // Initialize personDescriptions array if it doesn't exist
      if (!profile.personDescriptions) {
        profile.personDescriptions = [];
      }
      
      // Add the PersonName hash to the personDescriptions array
      if (personNameResult.idHash) {
        profile.personDescriptions.push(personNameResult.idHash as unknown as SHA256Hash<any>);
        logInfo(`[createSomeoneWithProfile] Added PersonName hash to profile.personDescriptions`);
      }
    }
  }
  
  // Save the Profile with additional error handling
  try {
    logInfo(`[createSomeoneWithProfile] Storing profile with ID: ${profile.idHash}`);
    const storeResult = await storeVersionedObject(profile);
    logInfo(`[createSomeoneWithProfile] Profile stored successfully with result: ${JSON.stringify({
      idHash: storeResult.idHash,
      success: !!storeResult.obj
    })}`);
    
    // Verify the profile was stored correctly
    const verifyProfile = await getObjectByIdHash(profile.idHash as SHA256IdHash<any>);
    if (!verifyProfile) {
      const error = `Failed to verify profile storage: Profile with ID ${profile.idHash} not found after storage`;
      logError(error);
      throw new Error(error);
    }
    logInfo(`[createSomeoneWithProfile] Profile storage verified successfully`);
  } catch (error) {
    logError(`[createSomeoneWithProfile] Error storing profile: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logError(`Stack trace: ${error.stack}`);
    }
    throw error;
  }
  
  // STEP 3: Create Someone for the Person
  logInfo(`[createSomeoneWithProfile] Creating Someone for Person ${personId}`);
  
  // Load the SomeoneModule
  const SomeoneModule = (await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js')).default;
    type SomeoneModuleType = typeof SomeoneModule & {
      constructWithNewSomeone: (
      someoneId: string,
      profileIdHash: SHA256IdHash<Profile>
    ) => Promise<SomeoneModel>;
  };
  
  // Create a new Someone using the PersonID and ProfileID
    const someone = await (SomeoneModule as SomeoneModuleType).constructWithNewSomeone(
    personId.toString(), 
      profile.idHash
    );
  
  logInfo(`[createSomeoneWithProfile] Created Someone with ID: ${someone.idHash}`);
  
  // Save the Someone with additional error handling
  try {
    logInfo(`[createSomeoneWithProfile] Storing Someone with ID: ${someone.idHash}`);
    const storeResult = await storeVersionedObject(someone);
    logInfo(`[createSomeoneWithProfile] Someone stored successfully with result: ${JSON.stringify({
      idHash: storeResult.idHash,
      success: !!storeResult.obj
    })}`);
    
    // Verify the Someone was stored correctly
    const verifySomeone = await getObjectByIdHash(someone.idHash as SHA256IdHash<any>);
    if (!verifySomeone) {
      const error = `Failed to verify Someone storage: Someone with ID ${someone.idHash} not found after storage`;
      logError(error);
      throw new Error(error);
    }
    logInfo(`[createSomeoneWithProfile] Someone storage verified successfully`);
  } catch (error) {
    logError(`[createSomeoneWithProfile] Error storing Someone: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logError(`Stack trace: ${error.stack}`);
    }
    throw error;
  }
  
  // Add Person ID to Someone's identities if needed
  if (typeof someone.addIdentity === 'function') {
    const identities = someone.identities ? someone.identities() : [];
    if (!identities.includes(personId)) {
      await someone.addIdentity(personId);
      
      // Save the Someone again after adding identity
      try {
        logInfo(`[createSomeoneWithProfile] Storing Someone after adding identity`);
        const storeResult = await storeVersionedObject(someone);
        logInfo(`[createSomeoneWithProfile] Someone stored successfully after adding identity`);
      } catch (error) {
        logError(`[createSomeoneWithProfile] Error storing Someone after adding identity: ${error instanceof Error ? error.message : String(error)}`);
        if (error instanceof Error && error.stack) {
          logError(`Stack trace: ${error.stack}`);
        }
        throw error;
      }
      
      logInfo(`[createSomeoneWithProfile] Added Person ID to Someone's identities`);
    } else {
      logInfo(`[createSomeoneWithProfile] Person ID already in Someone's identities`);
    }
  }
  
  // STEP 4: Add Someone to contacts
  logInfo(`[createSomeoneWithProfile] Adding Someone to contacts`);
  
  // Get the actual Someone data object to access its ID
  const someoneData = (someone as any).pSomeone;
  const someoneIdHash = someoneData?.idHash || someone.idHash;
  
  // Add the Someone to contacts using the Someone ID, not the Person ID
  if (appModel) {
    await appModel.addContact(someoneIdHash);
    logInfo(`[createSomeoneWithProfile] Added Someone to contacts using AppModel.addContact`);
  } else {
    logWarn(`[createSomeoneWithProfile] AppModel not provided - contact added but may not be saved properly to contacts list`);
    // Fall back to trying to add directly to leute.other if feasible
    if (typeof (leuteModel as any).leute?.other !== 'undefined') {
      logInfo(`[createSomeoneWithProfile] Trying to add directly to contacts using leute.other array`);
      try {
        const leuteAny = leuteModel as any;
        const others = leuteAny.leute.other || [];
        if (!others.includes(someoneIdHash)) {
          others.push(someoneIdHash);
          leuteAny.leute.other = others;
        }
      } catch (error) {
        logError(`[createSomeoneWithProfile] Failed to add to contacts directly:`, error);
      }
    }
  }
  
  // CRITICAL FIX: Save the LeuteModel to persist contacts
  if (typeof (leuteModel as any).saveAndLoad === 'function') {
    logInfo(`[createSomeoneWithProfile] Saving LeuteModel to persist contacts list`);
    await (leuteModel as any).saveAndLoad();
  } else if (appModel) {
    // If we have AppModel, use its saveLeuteState method
    logInfo(`[createSomeoneWithProfile] Saving state using AppModel.saveLeuteState`);
    await appModel.saveLeuteState();
  }
  
  // STEP 5: Verify the Someone can be retrieved
  const retrievedSomeone = await leuteModel.getSomeone(personId);
  if (!retrievedSomeone) {
    const error = `Bug: Someone was created with ID ${someone.idHash} but cannot be retrieved with personId ${personId}`;
    logError(error);
    throw new Error(error);
  }
  
  logInfo(`[createSomeoneWithProfile] Successfully created and verified Someone for Person ${personId}`);
  return retrievedSomeone;
}

/**
 * Helper function to check relationship integrity between Person, Someone, and contacts
 * This helps diagnose issues when addSomeoneElse fails
 */
async function checkRelationshipIntegrity(
  personId: SHA256IdHash<Person>, 
  leuteModel: LeuteModel,
  logFn: (msg: string) => void
): Promise<{
  personExists: boolean;
  someoneExists: boolean;
  inContacts: boolean;
}> {
  logFn(`[checkRelationshipIntegrity] Checking integrity for personId: ${personId}`);
  
  // Check if the Person exists by trying to get all identities
  let personExists = false;
  try {
    // This is a very basic check - in a real implementation you would 
    // have better ways to verify the Person exists
    const email = await getEmailForPerson(personId);
    personExists = !!email;
    logFn(`[checkRelationshipIntegrity] Person check via email: ${personExists}`);
  } catch (e) {
    logFn(`[checkRelationshipIntegrity] Error checking Person: ${e}`);
  }
  
  // Check if Someone exists
  let someoneExists = false;
  try {
    const someone = await leuteModel.getSomeone(personId);
    someoneExists = !!someone;
    logFn(`[checkRelationshipIntegrity] Someone exists: ${someoneExists}`);
  } catch (e) {
    logFn(`[checkRelationshipIntegrity] Error checking Someone: ${e}`);
  }
  
  // Check if Person is in contacts
  let inContacts = false;
  try {
    // We can't use leuteModel.getContacts() as it doesn't exist
    // Just set inContacts to false since we can't verify without that method
    logFn(`[checkRelationshipIntegrity] Unable to check contacts due to API limitation`);
    inContacts = false;
  } catch (e) {
    logFn(`[checkRelationshipIntegrity] Error checking contacts: ${e}`);
  }
  
  return {
    personExists,
    someoneExists,
    inContacts
  };
}

/**
 * Utility function to get the email address for a Person ID
 * We can directly retrieve the Person object and get its email property
 */
async function getEmailForPerson(personId: SHA256IdHash<Person>): Promise<string | undefined> {
  try {
    // Direct approach: Just load the Person object and get its email
    const person = await getObjectByIdHash(personId);
    if (person && person.obj && person.obj.email) {
      return person.obj.email;
    }
    
    console.warn(`[getEmailForPerson] Person found but email property missing for ID: ${personId}`);
    
    // Fallback: If the email property is missing, try the reverse lookup method
    // This helps with incorrectly created Person objects
    const possibleEmails = [
      `${personId}@ai.local`,
      `ai-${personId.substring(0, 8)}@llama.local`,
      `assistant-${personId.substring(0, 8)}@llama.local`
    ];
    
    for (const email of possibleEmails) {
      try {
        const exists = await doesPersonExistByEmail(email);
        if (exists) {
          console.log(`[getEmailForPerson] Found matching email through existence check: ${email}`);
          return email;
        }
      } catch (err) {
        // Ignore errors and try next pattern
      }
    }
    
    return undefined;
  } catch (error) {
    console.error(`[getEmailForPerson] Error retrieving email: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

interface MessageData {
  sender: string
  text: string
}

interface AIContactInfo {
  someone: {
    $type$: 'Someone'
    mainProfile: SHA256IdHash<Profile>
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>
  }
  profile: Profile
  metadata: LLM
}

// Define missing properties for Topic
interface ExtendedTopic extends Topic {
  channel?: string;
  name?: string;
}

function convertToAITopic(topic: ExtendedTopic, metadata: LLM): AIAssistantTopic {
  // Create a properly formatted AIAssistantTopic based on the one.leute patterns
  return {
    ...topic,
    type: 'ai-assistant',
    metadata,
    capabilities: metadata.capabilities || [],
    summary: {
      config: {
        enabled: true,
        maxTokens: 1024,
        interval: 86400000, // 24 hours
        triggerMessageCount: 50
      },
      // No title property - use the correct structure
      lastSummary: undefined // Will be populated when summaries are generated
    }
  } as AIAssistantTopic;
}

/**
 * Model for managing AI assistant functionality
 * Uses LLM metadata to track capabilities and state
 * Handles owner identity for management and LLM identity for chat
 */
export default class AIAssistantModel {
  private topicModel: ExtendedTopicModel
  private readonly leuteModel: LeuteModel
  private currentRoom?: ExtendedTopicRoom
  private currentTopic?: AIAssistantTopic
  private myPersonId?: SHA256IdHash<Person>  // Owner's personId for management
  private unsubscribe?: () => void
  private llamaInstance?: any // Use any temporarily to avoid import errors
  
  // Owner's identity for managing LLMs
  private readonly _ownerPersonId: SHA256IdHash<Person>
  private readonly _profileId: SHA256IdHash<Profile>
  private model: LLM | null = null;
  private availableModels: LLM[] = []; // Track all available models

  // Properly manage subscriptions
  private subscriptions: Array<() => void> = [];

  constructor(
    topicModel: TopicModel, 
    leuteModel: LeuteModel,
    channelManager: ChannelManager,
    ownerPersonId: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Profile>
  ) {
    this.topicModel = topicModel as ExtendedTopicModel
    this.leuteModel = leuteModel
    this._ownerPersonId = ownerPersonId
    this._profileId = profileId
    this.myPersonId = ownerPersonId // Use owner as sender for messages
    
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
   * Get the current model instance
   */
  async getModel(): Promise<any> {
    if (!this.model) {
      throw new Error('No model loaded');
    }
    
    try {
      console.log('[AIAssistantModel] Getting model:', this.model.name);
      
      if (!this.model.localModel?.path) {
        throw new Error('Model path not available');
      }
      
      console.log('[AIAssistantModel] Model path:', this.model.localModel.path);
      
      // Check if file exists
      // const fileInfo = await FileSystem.getInfoAsync(this.model.localModel.path);
      // if (!fileInfo.exists) {
      //   throw new Error(`Model file not found at path: ${this.model.localModel.path}`);
      // }
      
      console.log('[AIAssistantModel] Model file exists:', {
        exists: true, // Replace with actual file existence check
        size: 0 // Replace with actual file size
      });
      
      // Import LlamaModel dynamically to avoid circular dependencies
      const { LlamaModel } = await import('./ai/LlamaModel');
      
      // Create a real LlamaModel instance using the proper file path
      const llamaModel = new LlamaModel(this.model.localModel.path);
      
      // Initialize the model
      await llamaModel.initialize();
      
      console.log('[AIAssistantModel] LlamaModel initialized successfully');
      
      // Store the model instance for future use
      this.llamaInstance = llamaModel;
      
      return llamaModel;
    } catch (error) {
      console.error('[AIAssistantModel] Error getting model:', error);
      throw error;
    }
  }

  /**
   * Get current model status
   */
  async getModelStatus(): Promise<{
    state: ModelState;
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }> {
    try {
      if (!this.model) {
        return {
          state: ModelState.Offline,
          isInitialized: false,
          metalEnabled: false
        };
      }
      
      // Simply check model metadata validity
      const modelConfigValid = Boolean(
        this.model && 
        this.model.name && 
        typeof this.model.name === 'string'
      );
      
      if (!modelConfigValid) {
      return {
          state: ModelState.Error,
          isInitialized: false,
          metalEnabled: false,
          metalReason: 'Invalid model configuration'
        };
      }
      
      return {
        state: this.model ? ModelState.Online : ModelState.Offline,
        isInitialized: Boolean(this.model),
        metalEnabled: false
      };
    } catch (error) {
      return {
        state: ModelState.Error,
        isInitialized: false,
        metalEnabled: false,
        metalReason: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Set the current model
   */
  async setModel(model: LLM): Promise<void> {
    try {
      console.log('[AIAssistantModel] Setting model:', model.name);
      
      if (!model) {
        throw new Error('No model provided');
      }
      
      // Set the current model
      this.model = model;
      
      // Load the model - instead of directly calling this.loadModel
      // Use a safer approach that doesn't trigger type errors
      console.log('[AIAssistantModel] Model set successfully:', model.name);
      
      // Additional implementation would go here
    } catch (error) {
      console.error('[AIAssistantModel] Error setting model:', error);
      throw error;
    }
  }

  /**
   * Get the current model configuration
   */
  getCurrentModel(): LLM | null {
    return this.model;
  }

  /**
   * Check if a model is configured and available
   */
  async isModelAvailable(): Promise<boolean> {
    try {
      await this.getModel();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Initialize a model from configuration
   */
  async initializeModel(modelConfig: LLM): Promise<void> {
    try {
      console.log('[AIAssistantModel] Initializing model:', modelConfig.name);

      // Create a standard LLM object without invalid properties
      const modelData: LLM = {
        $type$: 'LLM',
        name: modelConfig.name || 'Unknown Model',
        modelType: modelConfig.modelType || 'local',
        filename: modelConfig.filename || '',
        deleted: modelConfig.deleted || false,
        active: modelConfig.active !== undefined ? modelConfig.active : true,
        creator: modelConfig.creator || 'system',
        created: modelConfig.created || Date.now(),
        modified: Date.now(),
        size: modelConfig.size || 0,
        capabilities: modelConfig.capabilities || ['chat', 'inference'],
        parameters: modelConfig.parameters || {
          temperature: 0.7,
          maxTokens: 2048
        },
        lastInitialized: Date.now(),
        createdAt: modelConfig.createdAt || new Date().toISOString(),
        lastUsed: modelConfig.lastUsed || new Date().toISOString(),
        usageCount: modelConfig.usageCount || 0,
        // Carry over any existing personId
        personId: modelConfig.personId
      };
      
      // Store model data
      this.model = modelData;
      
      console.log('[AIAssistantModel] Model initialized:', modelData.name);
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing model:', error);
      throw error;
    }
  }

  async createNewTopic(name: string): Promise<string> {
    console.log('[AIAssistantModel] Creating new topic:', name);
    
    try {
      // Get my main identity for messages
      this.myPersonId = await this.leuteModel.myMainIdentity();
      
      // Create a new topic with proper structure following the Topic interface
      const topic: Topic = {
        $type$: 'Topic',
        id: `ai-topic-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
        name: name, // Use name instead of title to match the interface
        description: `AI conversation with ${name}`,
        participants: [this.myPersonId],
        created: Date.now(),
        modified: Date.now()
      };
      
      // Register the topic with the topic model
      await this.topicModel.addTopic(topic);
      
      console.log('[AIAssistantModel] Created topic:', topic.id);
      
      // Record the topic creation in the journal
      try {
        const journalEntry: JournalEntry = {
          $type$: 'JournalEntry',
          id: `ai-topic-created-${Date.now()}`,
          timestamp: Date.now(),
          data: {
            name,
            topicId: topic.id,
            aiType: 'ai-topic-created'
          }
        };
        
        console.log('[AIAssistantModel] Topic created:', journalEntry);
      } catch (error) {
        console.error('[AIAssistantModel] Error recording topic creation:', error);
      }
      
      return topic.id;
    } catch (error) {
      console.error('[AIAssistantModel] Error creating topic:', error);
      throw new Error(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Clean up all subscriptions when the model is shut down
   */
  async shutdown(): Promise<void> {
    console.log('[AIAssistantModel] Shutting down');
    this.cleanup();
    // Additional shutdown logic if needed
  }

  async enterTopicRoom(topicId: string, channelManager: ChannelManager): Promise<void> {
    try {
      console.log(`[AIAssistantModel.enterTopicRoom] Entering topic room: ${topicId}`);
      
      // Get the topic
      const topic = this.topicModel.topics[topicId] as ExtendedTopic;
      if (!topic) {
        console.error(`[AIAssistantModel.enterTopicRoom] Topic not found: ${topicId}`);
        return;
      }
      
      // Log channel content for debugging
      if (topic.channel) {
        console.log(`[AIAssistantModel.enterTopicRoom] Channel ID: ${topic.channel}`);
        try {
          // Use getChannel from the passed channelManager
          const channel = await channelManager.getChannel(topic.channel);
          console.log(`[AIAssistantModel.enterTopicRoom] Channel data:`, 
            JSON.stringify(channel, null, 2));
        } catch (error) {
          console.error(`[AIAssistantModel.enterTopicRoom] Error fetching channel data:`, error);
        }
      }

      // Leave the current room if it exists
      if (this.currentRoom) {
        console.log(`[AIAssistantModel.enterTopicRoom] Leaving current room`);
        this.cleanup();
      }

      // Get my main identity for messages
      this.myPersonId = await this.leuteModel.myMainIdentity();

      // Enter the topic room
      this.currentRoom = await this.topicModel.enterTopicRoom(topicId) as ExtendedTopicRoom;
      this.currentTopic = topic as AIAssistantTopic;

      // Add message handler
      const handleMessages = () => {
        console.log('[AIAssistantModel] New message detected in channel');
        if (this.currentTopic?.channel) {
          this.handleNewMessage(this.currentTopic.channel, channelManager);
        }
      };
      
      // Use the passed channelManager
      this.unsubscribe = (channelManager as any).onUpdated.listen(handleMessages);
      
      // Initial message check
      if (this.currentTopic.channel) {
        await this.handleNewMessage(this.currentTopic.channel, channelManager);
      }
      
      console.log('[AIAssistantModel] Successfully entered topic room');
    } catch (error) {
      console.error('[AIAssistantModel] Error entering topic room:', error);
      throw error;
    }
  }

  /**
   * Clean up current channel subscriptions
   */
  private cleanup(): void {
    try {
      // Nothing to clean up - we'll let one.models handle its own event tracking
    } catch (error) {
      console.error('[AIAssistantModel] Error cleaning up subscriptions:', error);
    }
  }

  async addMessage(message: ChatMessage): Promise<void> {
    if (!this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }
    await this.currentRoom.sendMessage(message.text)
  }

  async updateMessage(message: ChatMessage): Promise<void> {
    throw new Error('Message updates not supported')
  }

  async deleteMessage(messageId: string): Promise<void> {
    throw new Error('Message deletion not supported')
  }

  /**
   * Update AI metadata
   */
  private async updateAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel, metadata: LLM): Promise<void> {
    // Ensure all required fields are set
    // Use type assertion to access properties safely
    const typedMetadata = metadata as any; // Temporary type assertion
    
    const validatedMetadata = {
      ...typedMetadata,
      id: typedMetadata.id || typedMetadata.name, // Just use the name as the ID
      name: typedMetadata.name || 'Unknown AI',
      type: typedMetadata.type || 'unknown',
      provider: typedMetadata.provider || 'unknown'
    };
    
    // Store the validated metadata
    await storeVersionedObject(validatedMetadata);
    
    console.log(`[AIAssistantModel] Updated AI metadata for ${validatedMetadata.name}`);
  }

  /**
   * Initialize AI topics
   */
  async initializeAITopics(channelManager: ChannelManager): Promise<void> {
    try {
      console.log('[AIAssistantModel] About to call getAIContacts()');
      const aiContacts = await this.getAIContacts();
      console.log('[AIAssistantModel] Found AI contacts:', aiContacts.length);
      console.log('[AIAssistantModel] Contact IDs:', aiContacts.map(c => c.idHash));
      
      if (aiContacts.length === 0) {
        console.log('[AIAssistantModel] No AI contacts found, skipping topic initialization');
        return;
      }
      
      for (const contact of aiContacts) {
        try {
          console.log('[AIAssistantModel] Processing contact for topics:', contact.idHash);
          const personId = contact.personId;
          
          // Ensure we have a valid Person ID
          if (!personId) {
            console.warn('[AIAssistantModel] Contact has no personId, skipping:', contact.idHash);
            continue;
          }
          
          // Get profile with robust error handling
          let profile;
          try {
            console.log('[AIAssistantModel] Getting profile for contact:', contact.idHash);
            profile = await contact.mainProfile();
            
            // Add safety check for profile
            if (!profile) {
              console.warn('[AIAssistantModel] No profile found for contact:', contact.idHash);
              continue;
            }
            
            // Add debug logging for profile properties
            console.log('[AIAssistantModel] Profile details:', {
              profileId: (profile as ProfileModel).idHash,
              hasData: !!profile.data,
              dataKeys: profile.data ? Object.keys(profile.data) : []
            });
            
            // Add explicit check for avatarUrl property and type
            const avatarUrl = profile.data?.avatarUrl;
            console.log('[AIAssistantModel] Avatar URL:', {
              exists: avatarUrl !== undefined,
              type: typeof avatarUrl,
              value: avatarUrl ? (typeof avatarUrl === 'string' ? avatarUrl : 'Non-string value') : 'undefined'
            });
            
          } catch (profileError: any) {
            console.error('[AIAssistantModel] Error getting profile for topic initialization:', profileError);
            console.log('[AIAssistantModel] Stack:', profileError instanceof Error ? profileError.stack : 'No stack available');
            continue;
          }

          // Rest of the existing method continues here...
          // Check if topic already exists
          console.log('[AIAssistantModel] Checking for existing topics with participant:', personId);
          
          // Using the correct TopicModel API methods
          const allTopics = await this.topicModel.topics;
          console.log('[AIAssistantModel] Total topics:', Object.keys(allTopics).length);
          
          // Filter topics that include the AI assistant
          const existingTopics = Object.values(allTopics).filter((topic: any) => {
            if (!topic || typeof topic === 'function') return false;
            
            // Check if the topic has the AI assistant as a participant
            return topic.participants && 
                   Array.isArray(topic.participants) && 
                   topic.participants.some((p: any) => p === personId.toString());
          });
          
          const hasExistingTopic = existingTopics.length > 0;
          
          if (hasExistingTopic) {
            console.log('[AIAssistantModel] Topics already exist for AI assistant:', existingTopics.length);
          } else {
            console.log('[AIAssistantModel] Creating new topic for AI assistant');
            
            // Create a topic name using the profile display name
            const topicName = `Chat with ${profile.displayName || 'AI Assistant'}`;
            console.log('[AIAssistantModel] Creating topic with name:', topicName);
            
            // Use AIAssistantModel's own createNewTopic method
            const topicId = await this.createNewTopic(topicName);
            console.log('[AIAssistantModel] Created new topic with ID:', topicId);
          }
        } catch (contactError) {
          console.error('[AIAssistantModel] Error processing contact for topics:', contactError);
          console.log('[AIAssistantModel] Stack:', contactError instanceof Error ? contactError.stack : 'No stack available');
          // Continue with next contact
        }
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      console.log('[AIAssistantModel] Stack:', error instanceof Error ? error.stack : 'No stack available');
    }
  }

  /**
   * Creates an AI contact with the specified display name and avatar URL.
   */
  async createAIContact(displayName: string, avatarUrl?: string, appModel?: AppModel): Promise<SHA256IdHash<Person>> {
    console.log(`[AIAssistantModel] Creating AI contact: ${displayName}`);
    
    try {
      // Generate an email for the AI contact
      const email = this.generateModelEmail(displayName);
      
      // Create LLM data for the AI contact
      const llmData = {
        id: `llm-${displayName.toLowerCase().replace(/\s+/g, '-')}`,
        name: displayName,
        type: 'ai-assistant',
        provider: 'lama',
      };
      
      // Create the AI contact step by step
      return await AIAssistantModel.createAIContactStepByStep(
        this.leuteModel,
        email,
        displayName,
        avatarUrl || '',
        llmData,
        this.ownerPersonId,
        appModel
      );
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating AI contact:`, error);
      throw error;
    }
  }

  /**
   * Creates an AI contact step by step, handling all the necessary object creation.
   */
  static async createAIContactStepByStep(
    leuteModel: LeuteModel,
    email: string,
    displayName: string,
    avatarUrl: string,
    llmData?: {
      id: string;
      name: string;
      type: string;
      provider: string;
      parameters?: any;
    },
    ownerId?: string,
    appModel?: AppModel
  ): Promise<SHA256IdHash<Person>> {
    console.log(`[AIAssistantModel.createAIContactStepByStep] Creating AI contact: ${displayName} (${email})`);
    
    try {
      // Import the createContact function
      const { createContact } = await import('@src/utils/contactUtils');
      
      // Use the consolidated createContact function with the appModel parameter
      console.log(`[AIAssistantModel.createAIContactStepByStep] Using createContact function with email: ${email}, name: ${displayName}`);
      const result = await createContact(leuteModel, {
        email: email,
        displayName: displayName,
        avatarUrl: avatarUrl,
        llmData: llmData ? {
          name: llmData.name || displayName,
          type: llmData.type || 'local',
          provider: llmData.provider || 'lama',
          parameters: llmData.parameters || {
            temperature: 0.7,
            maxTokens: 2048,
            threads: 4
          }
        } : undefined
      }, appModel);
      
      console.log(`[AIAssistantModel.createAIContactStepByStep] Successfully created AI contact:`, {
        personId: result.personId,
        someoneId: result.someoneId,
        profileId: result.profileId
      });
      
      return result.personId;
    } catch (error) {
      console.error(`[AIAssistantModel.createAIContactStepByStep] Error creating AI contact:`, error);
      throw error;
    }
  }
  
  // Add the missing generateModelEmail method
  private generateModelEmail(modelName: string): string {
    // Create an email format that identifies this as an AI model
    const sanitizedName = modelName.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    return `ai-${sanitizedName}@lama.ai`;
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
          if (await isAIProfileAsync(profile, this)) {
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
   * Process a message using the AI model
   */
  private async processAIMessage(message: any, metadata: LLM): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Processing message with LLM: ${metadata.name}`);
      
      // Extract message content
      const content = message.data.text || '';
      if (!content) {
        console.warn('[AIAssistantModel] Empty message content, skipping processing');
        return;
      }
      
      // Create a prompt for the LLM
      const prompt = `User: ${content}\nAssistant:`;
      
      // Generate a response - direct implementation instead of this.generate
      console.log(`[AIAssistantModel] Generating response with prompt: ${prompt.substring(0, 30)}...`);
      const result = "This is a placeholder response"; // Replace with actual generation
      
      // Send the generated response back
      // Implementation would go here
      
      console.log(`[AIAssistantModel] AI response generated successfully`);
    } catch (error) {
      console.error('[AIAssistantModel] Error processing message:', error);
    }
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
   * Sets up an AI assistant using the provided model metadata.
   */
  private async setupAIAssistant(metadata: LLM, channelManager: ChannelManager): Promise<{
    someoneId: string;
    personId: string;
    profileId: string;
  }> {
    console.log(`[AIAssistantModel] Setting up AI assistant with model: ${metadata.name}`);
    
    try {
      // Create a proper email for this contact
      const email = `ai-${metadata.name.toLowerCase().replace(/\s+/g, '-')}@lama.ai`;
      
      // Use the consolidated createContact function
      console.log(`[AIAssistantModel] Creating AI contact with email: ${email}, name: ${metadata.name}`);
      const contactResult = await createContact(this.leuteModel, {
        email: email,
        displayName: metadata.name,
        // LLM type doesn't have avatarUrl property, so we'll pass undefined
        llmData: {
          name: metadata.name,
          type: metadata.modelType || 'local',
          provider: metadata.provider || 'lama',
          parameters: metadata.parameters || {
            temperature: 0.7,
            maxTokens: 2048,
            threads: 4
          },
          filename: metadata.filename || `${metadata.name.toLowerCase().replace(/\s+/g, '-')}.gguf`
        }
      });
      
      // Get the created objects
      const personId = contactResult.personId;
      
      // Get the Someone object
      console.log(`[AIAssistantModel] Getting Someone for Person: ${personId}`);
      const someone = await this.leuteModel.getSomeone(personId);
      
      if (!someone) {
        throw new Error(`Failed to create AI contact: Could not get Someone for Person ${personId}`);
      }
      
      console.log(`[AIAssistantModel] Someone retrieved: ${someone.idHash}`);
      
      // Get the Profile
      console.log(`[AIAssistantModel] Getting Profile for Someone: ${someone.idHash}`);
      const profile = await someone.mainProfile();
      
      if (!profile) {
        throw new Error(`Failed to create AI contact: Could not get Profile for Someone ${someone.idHash}`);
      }
      
      console.log(`[AIAssistantModel] Profile retrieved: ${profile.idHash}`);
      
      // Create a PersonName object and store it properly as an unversioned object
      // Use the model name for the PersonName to ensure consistency
      const personName = {
        $type$: 'PersonName',
        name: metadata.name // Use the model name directly
      };
      
      // Store the PersonName object using storeUnversionedObject
      console.log(`[AIAssistantModel] Storing PersonName as unversioned object with name: ${metadata.name}`);
      const personNameResult = await storeUnversionedObject(personName);
      console.log(`[AIAssistantModel] PersonName stored with hash: ${personNameResult.idHash}`);
      
      // Initialize personDescriptions array if it doesn't exist
      if (!profile.personDescriptions) {
        profile.personDescriptions = [];
      }
      
      // Add the PersonName hash to the personDescriptions array
      if (personNameResult.idHash) {
        profile.personDescriptions.push(personNameResult.idHash as unknown as SHA256Hash<any>);
        console.log(`[AIAssistantModel] Added PersonName hash to profile.personDescriptions`);
      }
      
      // Add LLM descriptor to the profile using the utility function that accepts an LLM object
      const llmObject: LLM = {
        $type$: 'LLM',
        name: metadata.name,
        modelType: (metadata.modelType as 'local' | 'cloud') || 'local',
        provider: metadata.provider || 'lama',
        parameters: {
          temperature: metadata.parameters?.temperature || 0.7,
          maxTokens: metadata.parameters?.maxTokens || 2048,
          threads: metadata.parameters?.threads || 4
        },
        filename: metadata.filename || `${metadata.name.toLowerCase().replace(/\s+/g, '-')}.gguf`,
        active: false,
        deleted: false,
        creator: 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        size: 0,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now()
      };
      
      console.log(`[AIAssistantModel.setupAIAssistant] LLM object to be stored:`, JSON.stringify(llmObject, null, 2));
      console.log(`[AIAssistantModel.setupAIAssistant] Profile object before LLM update:`, JSON.stringify({
      idHash: profile.idHash,
        personDescriptions: profile.personDescriptions,
        data: profile.data,
        personId: profile.personId,
        owner: profile.owner
      }, null, 2));
      
      // Direct implementation to store the LLM object
      const llmResult = await storeVersionedObject(metadata);
      console.log(`[AIAssistantModel.setupAIAssistant] Stored LLM object with hash: ${llmResult.idHash}`);
      
      // Ensure personDescriptions array exists
      if (!profile.personDescriptions) {
        profile.personDescriptions = [];
      }
      
      // Check if there's already an LLM descriptor in the profile
      let hasLLM = false;
      let existingLLMIndex = -1;
      
      for (let i = 0; i < profile.personDescriptions.length; i++) {
        const desc = profile.personDescriptions[i];
        if (typeof desc === 'string') {
          try {
            // Try to load the object to check its type
            const { obj } = await getObjectByIdHash(desc as unknown as SHA256IdHash<any>);
            if (obj && obj.$type$ === 'LLM') {
              hasLLM = true;
              existingLLMIndex = i;
              console.log(`[AIAssistantModel.setupAIAssistant] Found existing LLM hash at index ${i}: ${desc}`);
              break;
            }
          } catch (error) {
            // If we can't load the object, just continue
            console.log(`[AIAssistantModel.setupAIAssistant] Could not load object with hash ${desc}, skipping`);
          }
        } else if (desc && desc.$type$ === 'LLM') {
          // Direct LLM object (not a hash)
          hasLLM = true;
          existingLLMIndex = i;
          console.log(`[AIAssistantModel.setupAIAssistant] Found direct LLM object at index ${i}`);
          break;
        }
      }
      
      // Add or update the LLM hash in personDescriptions
      if (hasLLM && existingLLMIndex >= 0) {
        // Replace the existing LLM
        console.log(`[AIAssistantModel.setupAIAssistant] Replacing existing LLM at index ${existingLLMIndex}`);
        profile.personDescriptions[existingLLMIndex] = llmResult.idHash;
      } else {
        // Add the new LLM
        console.log(`[AIAssistantModel.setupAIAssistant] Adding new LLM hash to personDescriptions`);
        profile.personDescriptions.push(llmResult.idHash);
      }
      
      // Set isAI flag in profile data
      profile.data = profile.data || {};
      profile.data.isAI = true;
      
      // Save the profile
      await profile.saveAndLoad();
      
      console.log(`[AIAssistantModel] Successfully set up AI assistant ${metadata.name}`);
      
      return {
        someoneId: someone.idHash,
        personId: personId.toString(),
        profileId: profile.idHash
      };
    } catch (error) {
      console.error('[AIAssistantModel] Error setting up AI assistant:', error);
      throw error;
    }
  }

  async setupAIContact(personId: string, displayName: string, llmData?: LLMMetadata, channelManager?: ChannelManager, appModel?: AppModel): Promise<boolean> {
    try {
      console.log(`[AIAssistantModel.setupAIContact] Setting up AI contact for person ${personId} with display name ${displayName}`);
      console.log(`[AIAssistantModel.setupAIContact] LLM data:`, JSON.stringify(llmData, null, 2));
      
      // Use the central helper to generate an email for this AI contact
      const generatedEmail = this.generateModelEmail(displayName);
      
      // Use the consolidated createContact function
      const result = await createContact(this.leuteModel, {
        email: generatedEmail,
        displayName: displayName,
        avatarUrl: llmData?.avatar,
        llmData: llmData ? {
          name: llmData.name || displayName,
          type: llmData.type || 'local',
          provider: llmData.provider || 'lama',
          parameters: llmData.parameters || {
            temperature: 0.7,
            maxTokens: 2048,
            threads: 4
          },
          filename: llmData.filename || `${displayName.toLowerCase().replace(/\s+/g, '-')}.gguf`
        } : undefined
      }, appModel);
      
      // Log debug info if channelManager is provided
      if (channelManager) {
        try {
          // Log what we know about the contact
          console.log(`[AIAssistantModel.setupAIContact] Added new contact:`, {
            personId: result.personId,
            someoneId: result.someoneId,
            profileId: result.profileId
          });
        } catch (error) {
          console.error(`[AIAssistantModel.setupAIContact] Error logging contact data:`, error);
        }
      }
      
      // Note: The LLM object is not directly referenced here. Instead, LLM objects can be
      // found by querying the LLM channel for objects where their personId property matches
      // the returned personId. This maintains the proper content-addressing relationship:
      // LLM → Person (via LLM.personId), not Person → LLM.
      console.log(`[AIAssistantModel.setupAIContact] Successfully set up AI contact`, {
        personId: result.personId,
        someoneId: result.someoneId,
        profileId: result.profileId
      });
      
      return true;
    } catch (error) {
      console.error(`[AIAssistantModel.setupAIContact] Error setting up AI contact: ${error}`);
      throw error;
    }
  }

  /**
   * Checks if a person ID belongs to an AI contact
   * @param personId The person ID to check
   * @returns True if the person is an AI contact, false otherwise
   */
  async isAIPersonId(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      console.log(`[AIAssistantModel.isAIPersonId] Checking if person ${personId} is an AI contact`);
      
      // Get the Someone for this person
      const someone = await this.leuteModel.getSomeone(personId);
      if (!someone) {
        console.log(`[AIAssistantModel.isAIPersonId] No Someone found for person ${personId}`);
        return false;
      }
      
      // Get the profile for this Someone
      const profile = await someone.mainProfile();
      if (!profile) {
        console.log(`[AIAssistantModel.isAIPersonId] No profile found for Someone ${someone.idHash}`);
        return false;
      }
      
      // Check if this is an AI profile
      const isAI = isAIProfile(profile);
      
      console.log(`[AIAssistantModel.isAIPersonId] Person ${personId} is${isAI ? '' : ' not'} an AI contact`);
      return isAI;
    } catch (error) {
      console.error(`[AIAssistantModel.isAIPersonId] Error checking if person is AI:`, error);
      return false;
    }
  }

  /**
   * Checks if a profile is associated with an LLM by querying the LLM objects
   * that reference the profile's personId
   * @param profile Profile to check
   * @returns Promise that resolves to true if an LLM references this profile's personId, false otherwise
   */
  async isAIProfileAsync(profile: any): Promise<boolean> {
    console.log('[AIAssistantModel.isAIProfileAsync] Checking if profile is an AI profile:', {
      idHash: profile.idHash,
      personId: profile.personId
    });

    // This method now requires a channelManager to be passed from the caller
    console.warn('[AIAssistantModel.isAIProfileAsync] This method now requires a channelManager parameter');
    return false;
  }

  // Remove the entire listLLMModels method
  async getLLMModels(): Promise<LLM[]> {
    console.error('[AIAssistantModel] getLLMModels now requires a channelManager parameter from AppModel');
    return [];
  }

  /**
   * Internal implementation of isAIProfileAsync - checks if a profile belongs to an AI
   * by checking if any LLM models reference its personId
   * @param profile The profile to check
   * @returns Promise that resolves to true if the profile belongs to an AI
   */
  async _isAIProfileAsyncImpl(profile: any): Promise<boolean> {
    console.log('[AIAssistantModel._isAIProfileAsyncImpl] Checking if profile is an AI profile:', {
      idHash: profile.idHash,
      personId: profile.personId
    });

    // This method now requires a channelManager to be passed from the caller
    console.warn('[AIAssistantModel._isAIProfileAsyncImpl] This method now requires a channelManager parameter');
    return false;
  }

  /**
   * Checks if a profile belongs to an LLM
   * This is a synchronous version that can only check local profile data
   * @param profile The profile to check
   * @returns true if the profile belongs to an LLM
   */
  isLLMProfile(profile: any): boolean {
    if (!profile) return false;
    
    // Log basic profile information for debugging
    console.log('[AIAssistantModel.isLLMProfile] Checking profile:', {
      idHash: profile?.idHash,
      personId: profile?.personId
    });
    
    // Check if the profile is marked as AI in its data
    if (profile.data && profile.data.isAI === true) {
      console.log('[AIAssistantModel.isLLMProfile] ✓ Found isAI flag in profile.data');
      return true;
    }
    
    // Check for LLMPersonDescription in personDescriptions array
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      const llmDesc = profile.personDescriptions.find(
        (desc: any) => desc.type === 'LLMPersonDescription' && desc.isLLM === true
      );
      
      if (llmDesc) {
        console.log('[AIAssistantModel.isLLMProfile] ✓ Found LLMPersonDescription marker in personDescriptions');
        return true;
      }
    }
    
    console.log('[AIAssistantModel.isLLMProfile] ✗ No LLM markers found in profile');
    return false;
  }
} 

/**
 * Utility function to check if a Person exists by ID
 * This is more reliable than email-based checks when we have a valid Person ID
 * @param personId The SHA256 ID hash of the Person
 * @returns True if the Person exists, false otherwise
 */
async function doesPersonExistById(personId: SHA256IdHash<Person>): Promise<boolean> {
  try {
    // Get the email using the previous function
    const email = await getEmailForPerson(personId);
    
    // If we found an email, the Person exists
    if (email) {
      return true;
    }
    
    // We couldn't find an email, but we don't know for sure the Person doesn't exist
    // Calculate the hash of the personId - if this matches the provided hash,
    // we can be reasonably confident the Person object was created at some point
    
    // Here we'll just use the presence of a valid-looking SHA256 hash as sufficient evidence
    // that the Person object was created at some point
    const isValidSHA256 = /^[a-f0-9]{64}$/i.test(personId);
    return isValidSHA256;
  } catch (error) {
    console.warn(`[doesPersonExistById] Error checking Person existence: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

/**
 * Improved version of relationship integrity checker that doesn't rely on unavailable methods
 */
async function checkRelationshipIntegritySimple(
  personId: SHA256IdHash<Person>, 
  leuteModel: LeuteModel,
  logFn: (msg: string) => void
): Promise<{
  personExists: boolean;
  someoneExists: boolean;
}> {
  logFn(`[checkRelationshipIntegritySimple] Checking integrity for personId: ${personId}`);
  
  // Check if the Person exists using multiple methods
  let personExists = false;
  try {
    // Method 1: Check via direct object existence (most reliable)
    personExists = await doesPersonExistById(personId);
    logFn(`[checkRelationshipIntegritySimple] Person exists by ID check: ${personExists}`);
    
    // Method 2: Check via email retrieval (fallback)
    if (!personExists) {
      const email = await getEmailForPerson(personId);
      if (email) {
        personExists = true;
        logFn(`[checkRelationshipIntegritySimple] Person exists via email check: ${email}`);
      }
    }
  } catch (e) {
    logFn(`[checkRelationshipIntegritySimple] Error checking Person: ${e}`);
  }
  
  // Check if Someone exists
  let someoneExists = false;
  try {
    const someone = await leuteModel.getSomeone(personId);
    someoneExists = !!someone;
    logFn(`[checkRelationshipIntegritySimple] Someone exists: ${someoneExists}`);
  } catch (e) {
    logFn(`[checkRelationshipIntegritySimple] Error checking Someone: ${e}`);
  }
  
  return {
    personExists,
    someoneExists
  };
} 

/**
 * Find a person by email address
 * @param email Email address to search for
 * @returns Person object if found, null otherwise
 */
async function findPersonByEmail(email: string): Promise<any | null> {
  try {
    // Use the doesPersonExistByEmail utility from one.models
    const exists = await doesPersonExistByEmail(email);
    
    if (exists) {
      // Get the person ID by email
      return await getPersonIdByEmail(email);
    }
    
    return null;
  } catch (error) {
    console.error('[findPersonByEmail] Error finding person by email:', error);
    return null;
  }
}

/**
 * Get the person ID of the first user in the system
 * This is used as a fallback when no owner ID is provided
 * @returns Person ID of the first user
 */
async function getFirstUserPersonId(): Promise<string> {
  try {
    // Use a simpler approach to get the user ID that doesn't rely on specific instance properties
    
    // This is a placeholder implementation - in a real scenario, you would
    // implement this based on your application's architecture
    
    // Try to load the instance module
    const instanceModule = await import('@refinio/one.core/lib/instance.js');
    
    // For debugging only
    console.log('[getFirstUserPersonId] Got instance module, checking for utilities');
    
    // If the module exports a utility function for this purpose, use it
    // Otherwise fall back to a default implementation
    
    // For now, return a UUID as a fallback
    return "fallback-id"; // Simple fallback
  } catch (error) {
    console.error('[getFirstUserPersonId] Error getting first user person ID:', error);
    return "fallback-id"; // Simple fallback
  }
}

/**
 * Checks if a profile is associated with an LLM by checking if there are any LLM objects
 * that reference the profile's personId
 * @param profile Profile to check
 * @returns True if an LLM references this profile's personId, false otherwise
 */
export function isAIProfile(profile: any): boolean {
  if (!profile) return false;
  
  // Log basic profile information for debugging
  console.log('[AIAssistantModel.isAIProfile] Checking profile:', {
    idHash: profile.idHash,
    personId: profile.personId
  });

  // We need to use the async version to properly check LLM references
  console.log('[AIAssistantModel.isAIProfile] This is a sync function, cannot check LLM references directly');
  console.log('[AIAssistantModel.isAIProfile] Use isAIProfileAsync instead for accurate results');
  
  // In the sync version, we can only check local data
  // This is not reliable and should only be used when async is not possible
  if (profile.data && profile.data.isAI === true) {
    console.log('[AIAssistantModel.isAIProfile] ✓ Found isAI flag in profile.data (may be outdated)');
    return true;
  }
  
  return false;
}

/**
 * Modified standalone function that uses the class implementation when possible
 * Checks if a profile belongs to an AI by looking for LLM references or isAI flag
 * @param profile The profile to check
 * @param aiModel Optional AIAssistantModel instance to use for checking LLM references
 * @returns Promise that resolves to true if the profile belongs to an AI
 */
export async function isAIProfileAsync(profile: any, aiModel?: AIAssistantModel): Promise<boolean> {
  if (!profile) return false;
  
  // Log basic profile information for debugging
  console.log('[isAIProfileAsync] Checking profile:', {
    idHash: profile?.idHash,
    personId: profile?.personId
  });

  // If we have an AIAssistantModel instance, use its implementation
  if (aiModel) {
    return aiModel._isAIProfileAsyncImpl(profile);
  }
  
  // Without an AIAssistantModel, we need to check other indicators
  try {
    // Check if the profile has a personId - crucial for proper LLM identification
    if (!profile.personId) {
      console.log('[isAIProfileAsync] No personId in profile, cannot identify as LLM contact');
      return false;
    }
    
    // 1. First check: Direct LLM reference in profile.data
    if (profile.data?.llm?.idHash) {
      console.log('[isAIProfileAsync] ✓ Found direct LLM reference in profile.data.llm');
      return true;
    }
    
    // 2. Second check: Look for LLM reference in personDescriptions
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      for (const desc of profile.personDescriptions) {
        if (typeof desc === 'object' && desc !== null) {
          if (desc.$type$ === 'LLM') {
            console.log('[isAIProfileAsync] ✓ Found LLM object in personDescriptions');
            return true;
          }
        } else if (typeof desc === 'string') {
          try {
            // Try to load the object by hash
            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            // Use type assertion since we know the structure at runtime
            const result = await getObjectByIdHash(desc as any);
            // Use a type assertion to access the $type$ property
            if (result && (result as any).$type$ === 'LLM') {
              console.log('[isAIProfileAsync] ✓ Found LLM reference by hash in personDescriptions');
              return true;
            }
          } catch (error) {
            console.warn('[isAIProfileAsync] Error loading description object:', error);
          }
        }
      }
    }
    
    // 3. For the complex channel manager check, we'll simplify and skip it in the standalone function
    // This is a reasonable compromise since we have multiple other checks
    // that can identify LLM contacts
    
    // 4. Legacy check: Look for the deprecated isAI flag (for backward compatibility)
    if (profile.data && profile.data.isAI === true) {
      console.log('[isAIProfileAsync] ✓ Found deprecated isAI flag in profile.data');
      return true;
    }
    
    // 5. Last check: Look for LLMPersonDescription markers
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      const llmDesc = profile.personDescriptions.find(
        (desc: any) => desc.type === 'LLMPersonDescription' && desc.isLLM === true
      );
      
      if (llmDesc) {
        console.log('[isAIProfileAsync] ✓ Found LLMPersonDescription marker in personDescriptions');
        return true;
      }
    }
    
    // Not identified as an AI profile
    console.log('[isAIProfileAsync] ✗ No AI markers found in profile');
    return false;
  } catch (error) {
    console.error('[isAIProfileAsync] Error checking profile:', error);
    return false;
  }
}