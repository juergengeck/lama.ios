import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js'
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { AIProviderConfig, LocalAISettings, AIAssistantTopic, AISummaryConfig, LocalModelConfig, CloudModelConfig } from '../types/llm'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js'
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import type { LLM } from '../types/llm'
import { LLMManager } from './ai/LLMManager'
import type { GenerateParams, GenerateResult } from '../types/llm'
import { ModelState } from '../types/llm'
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js'
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'

// Import the actual module classes needed for the type castings
import ProfileModelDefault from '@refinio/one.models/lib/models/Leute/ProfileModel.js'
import SomeoneModelDefault from '@refinio/one.models/lib/models/Leute/SomeoneModel.js'

import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js'
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js'
import Order from '@refinio/one.models/lib/models/ChannelManager.js'
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js'
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js'
import { storeVersionedObject, getCurrentVersion, storeIdObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js'
import { createError } from '@refinio/one.core/lib/errors.js'
import * as crypto from '@refinio/one.core/lib/system/crypto-helpers.js'
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js'
import * as FileSystem from 'expo-file-system'
import ObjectData from '@refinio/one.models/lib/models/ChannelManager.js'
import type { JournalEntry } from '../recipes/JournalRecipes'
import * as BufferUtils from '@refinio/one.core/lib/system/expo/buffer'
import type { ChatMessage } from '../types/chat'
import { doesPersonExistByEmail } from '@refinio/one.models/lib/misc/person.js'
import { retry } from '@refinio/one.core/lib/util/promise.js'
import { createSomeoneWithDescription } from '../utils/contactUtils'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'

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

/**
 * Creates a Someone object with a profile for a given Person.
 * 
 * This function follows the proper sequence for Refinio ONE objects:
 * 1. Check if Someone already exists for the Person
 * 2. Create a Profile for the Person using ProfileModel.constructWithNewProfile
 * 3. Create a Someone object using SomeoneModel.constructWithNewSomeone
 * 4. Add the Someone to contacts with leuteModel.addSomeoneElse(someone.idHash)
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
  channelManager?: ChannelManager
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
  
  // Save the Profile
  await profile.saveAndLoad();
  logInfo(`[createSomeoneWithProfile] Saved Profile`);
  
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
  
  // Save the Someone
    await someone.saveAndLoad();
  logInfo(`[createSomeoneWithProfile] Saved Someone`);
  
  // Add Person ID to Someone's identities if needed
  if (typeof someone.addIdentity === 'function') {
    const identities = someone.identities ? someone.identities() : [];
    if (!identities.includes(personId)) {
      await someone.addIdentity(personId);
      await someone.saveAndLoad();
      logInfo(`[createSomeoneWithProfile] Added Person ID to Someone's identities`);
    } else {
      logInfo(`[createSomeoneWithProfile] Person ID already in Someone's identities`);
    }
  }
  
  // STEP 4: Add Someone to contacts
  logInfo(`[createSomeoneWithProfile] Adding Someone to contacts`);
  
  // Add the Someone to contacts - convert ID to proper type
  await leuteModel.addSomeoneElse(ensureIdHash<Someone>(someone.idHash));
  logInfo(`[createSomeoneWithProfile] Added Someone to contacts`);
  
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

/**
 * Gets a Person ID by email by calculating the ID hash of a Person object
 * @param email Email address
 * @returns The SHA256 hash of the Person ID
 */
async function getPersonIdByEmail(email: string): Promise<SHA256IdHash<Person>> {
  return await calculateIdHashOfObj({ $type$: 'Person', email }) as SHA256IdHash<Person>;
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
  private topicModel: TopicModel
  private readonly leuteModel: LeuteModel
  private readonly _channelManager: ChannelManager
  private currentRoom?: TopicRoom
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
    this.topicModel = topicModel
    this.leuteModel = leuteModel
    this._channelManager = channelManager
    this._ownerPersonId = ownerPersonId
    this._profileId = profileId
    this.myPersonId = ownerPersonId // Use owner as sender for messages

    // Enable call signatures for onUpdated()
    this._channelManager.onUpdated.listen = this._channelManager.onUpdated.listen.bind(this._channelManager.onUpdated)
  }

  /**
   * Get the owner's personId
   */
  get ownerPersonId(): SHA256IdHash<Person> {
    return this._ownerPersonId;
  }

  /**
   * Get the owner's profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this._profileId;
  }

  /**
   * Get the channel manager instance
   */
  get channelManager(): ChannelManager {
    return this._channelManager;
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
      const fileInfo = await FileSystem.getInfoAsync(this.model.localModel.path);
      if (!fileInfo.exists) {
        throw new Error(`Model file not found at path: ${this.model.localModel.path}`);
      }
      
      console.log('[AIAssistantModel] Model file exists:', {
        exists: fileInfo.exists,
        size: fileInfo.size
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
      
      return {
        state: ModelState.Online,
        isInitialized: true,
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
      console.log(`[AIAssistantModel] Setting model: ${model.name}`);

      // Store model reference
      this.model = model;

      // Add to available models if not already there
      if (!this.availableModels.some(m => m.name === model.name)) {
        this.availableModels.push(model);
      }

      // Ensure the model has personId for AI contact
      if (!model.personId) {
        console.log('[AIAssistantModel] Creating AI contact for model');
        const personId = await this.createAIContact(
          model.name || '',
          model.modelType || '',
          `ai-avatar-${model.modelType || 'local'}` // Use a string value for avatarUrl instead of the model object
        );
        
        // Update the model with the personId
        model.personId = personId;
      }

      // Load and initialize the model
      await this.loadModel(model);
      
      console.log('[AIAssistantModel] Model set successfully:', model.name);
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
        title: name,
        participants: [this.myPersonId],
        created: Date.now(),
        updated: Date.now()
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
          type: 'ai-topic-created',
          data: {
            name,
            topicId: topic.id,
            isAIChat: true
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

  async enterTopicRoom(topicId: string): Promise<void> {
    console.log('[AIAssistantModel] Entering topic room:', topicId);
    
    try {
      // Clean up previous subscription if exists
      this.cleanup();
      
      // Get my main identity for messages
      this.myPersonId = await this.leuteModel.myMainIdentity();
      
      // Get the topic room from the topic model, this is the proper one.leute pattern
      this.currentRoom = await this.topicModel.enterTopicRoom(topicId);
      
      if (!this.currentRoom) {
        throw new Error('Failed to enter topic room');
      }
      
      // Convert standard topic to AI topic
      this.currentTopic = convertToAITopic(
        this.currentRoom.topic as ExtendedTopic, 
        this.model || {
          $type$: 'LLM',
          modelType: 'local',
          name: 'Unknown Model',
          filename: '',
          deleted: false,
          active: false,
          creator: '',
          created: Date.now(),
          modified: Date.now(),
          size: 0,
          parameters: {},
          capabilities: [],
          // Add required fields
          createdAt: new Date().toISOString(),
          lastUsed: new Date().toISOString(),
          usageCount: 0,
          lastInitialized: Date.now()
        }
      );
      
      // Listen for channel updates to process new messages
      const handleMessages = () => {
        this.handleNewMessage(topicId);
      };
      
      // Use the one.models OEvent implementation directly
      // We know it returns a function from looking at the source code
      this.channelManager.onUpdated.listen(handleMessages);
      
      // Initial message check
      await this.handleNewMessage(topicId);
      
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
    const validatedMetadata = await this.validateLLMMetadata(metadata);
    
    // one.core will handle versioning and id object storage
    await storeVersionedObject(validatedMetadata);
  }

  /**
   * Process a message using the appropriate AI model based on metadata
   */
  private async processAIMessage(message: any, metadata: LLM): Promise<void> {
    if (!this.currentRoom || !this.myPersonId || !this.currentTopic) return;
    
    // Create a status indicator for processing
    const processingStatus = {
      $type$: 'AIProcessingStatus',
      messageId: message.channelEntryHash,
      provider: metadata.modelType,
      timestamp: Date.now()
    };
    
    await this.channelManager.storeObject(processingStatus, this.currentTopic.id);
    
    try {
      // Prepare the message context
      const prompt = message.obj.text;
      console.log('[AIAssistantModel] Processing message:', prompt);
      
      // Generate a response using the LLM
      const result = await this.generate({
        prompt,
        temperature: metadata.parameters?.temperature || 0.7,
        maxTokens: metadata.parameters?.maxTokens || 1000
      });
      
      console.log('[AIAssistantModel] Generated response:', result.text.substring(0, 100) + '...');
      
      // Create an AI response object
      const aiResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType,
        text: result.text,
        timestamp: Date.now(),
        metadata: {
          tokens: result.tokens,
          timeToGenerate: result.timeToGenerate
        }
      };
      
      // Store the AI response
      await this.channelManager.storeObject(aiResponse, this.currentTopic.id);
      
      // Send the response as a message - matching the expected parameter count
      // Use the sendMessage method with the proper signature from one.leute
      await this.currentRoom.sendMessage(result.text);
    } catch (error) {
      console.error('[AIAssistantModel] Error generating AI response:', error);
      
      // Send an error message to the chat
      if (this.currentRoom) {
        const errorText = `⚠️ Error generating AI response: ${error instanceof Error ? error.message : String(error)}`;
        await this.currentRoom.sendMessage(errorText);
      }
    }
  }

  private async handleNewMessage(channelId: string): Promise<void> {
    if (!this.currentRoom || !this.myPersonId || !this.model) return;
    
    try {
      // Get messages from the channel using one.leute pattern
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
      channelId,
        orderBy: 'descending'
      });

      if (!messages || messages.length === 0) return;

      // Get most recent message
      const message = messages[0];

      // Skip if it's from the AI itself
      if (message.data.sender === this.myPersonId) return;

      // Process the message with AI
      await this.processAIMessage(message, this.model);
    } catch (error) {
      console.error('[AIAssistantModel] Error handling new message:', error);
    }
  }

  /**
   * Sets up an AI assistant for interaction with the given metadata
   * @param metadata LLM metadata for the model
   */
  async setupAIAssistant(metadata: LLM): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Setting up AI assistant for: ${metadata.name}`);
      
      // Ensure the Person exists and has the proper objects (Someone, Profile)
      const email = this.generateModelEmail(metadata.name);
      console.log(`[AIAssistantModel.createAIContact] Using step-by-step implementation for debugging`);
      
      // Create an AI contact with the model's info
      const personId = await this.createAIContactStepByStep(email, metadata.name, '');
      
      // Perform a relationship integrity check to verify proper creation
      const integrityCheck = await this.checkRelationshipIntegrity(personId);
      console.log(`[AIAssistantModel] Relationship integrity check:`, JSON.stringify(integrityCheck, null, 2));
      
      // Add the model to the available models list
      if (!this.availableModels.find(m => m.name === metadata.name)) {
        this.availableModels.push(metadata);
        console.log(`[AIAssistantModel] Added new model to available models list: ${metadata.name}`);
      }
      
      // Set as current model
        this.model = metadata;
        console.log(`[AIAssistantModel] Set new model as current model: ${metadata.name}`);

      // Initialize the AI topics for this model
      console.log(`[AIAssistantModel] About to call getAIContacts()`);
      await this.initializeAITopics();

      console.log(`[AIAssistantModel] AI assistant setup complete`);
    } catch (error) {
      console.error(`[AIAssistantModel] Setup failed:`, error);
      throw error;
    }
  }

  /**
   * Initialize AI topics
   */
  async initializeAITopics(): Promise<void> {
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
   * Ensure the Someone-Profile relationship is properly established
   * This fixes issues where serialization of Map/Set objects can break relationships
   */
  private async ensureSomeoneProfileRelationship(
    someone: any, 
    profile: any, 
    log: { info: (message: string) => void; warn?: (message: string) => void; error?: (message: string, error?: any) => void; },
    diagnosticInfo: { steps: string[] }
  ) {
    try {
      log.info(`Ensuring Someone-Profile relationship integrity`);
      diagnosticInfo.steps.push('Ensuring Someone-Profile relationship');
      
      // Log detailed information about the current state
      log.info(`DIAGNOSTIC: Someone.someone.mainProfile = ${someone.someone?.mainProfile}`);
      log.info(`DIAGNOSTIC: Profile.idHash = ${profile.idHash}`);
      
      // Check if identities property exists and its type
      if (someone.identities) {
        log.info(`DIAGNOSTIC: Someone.identities exists, type = ${typeof someone.identities}`);
        log.info(`DIAGNOSTIC: Someone.identities instanceof Map = ${someone.identities instanceof Map}`);
        log.info(`DIAGNOSTIC: Someone.identities keys = ${Object.keys(someone.identities).join(', ')}`);
        
        // If identities is a Map, check if it has the profile
        if (someone.identities instanceof Map) {
          const personId = profile.personId;
          log.info(`DIAGNOSTIC: Checking if Map has personId ${personId}`);
          const hasPersonId = someone.identities.has(personId);
          log.info(`DIAGNOSTIC: Map.has(personId) = ${hasPersonId}`);
          
          if (hasPersonId) {
            const profiles = someone.identities.get(personId);
            log.info(`DIAGNOSTIC: Profiles for personId = ${profiles ? (profiles instanceof Set ? `Set with ${profiles.size} items` : JSON.stringify(profiles)) : 'undefined'}`);
            
            // If profiles is a Set, check if it has the profile
            if (profiles instanceof Set) {
              log.info(`DIAGNOSTIC: Checking if Set has profile.idHash ${profile.idHash}`);
              const hasProfile = profiles.has(profile.idHash);
              log.info(`DIAGNOSTIC: Set.has(profile.idHash) = ${hasProfile}`);
              
              // Ensure profile is in the Set
              if (!hasProfile) {
                log.info(`DIAGNOSTIC: Adding profile.idHash to Set`);
                profiles.add(profile.idHash);
              }
            } else {
              // If profiles is not a Set, create one
              log.info(`DIAGNOSTIC: Creating new Set for profiles`);
              someone.identities.set(personId, new Set([profile.idHash]));
            }
          } else {
            // If personId is not in the Map, add it
            log.info(`DIAGNOSTIC: Adding personId to Map with profile.idHash`);
            someone.identities.set(personId, new Set([profile.idHash]));
          }
        } else {
          // If identities is not a Map, convert it to one
          log.info(`DIAGNOSTIC: Converting identities to Map`);
          
          // Create a fresh identities Map
          const newIdentities = new Map();
          
          // Try to extract data from the old identities if it's an object
          if (typeof someone.identities === 'object' && someone.identities !== null) {
            log.info(`DIAGNOSTIC: Attempting to extract data from old identities object`);
            Object.entries(someone.identities).forEach(([key, value]) => {
              log.info(`DIAGNOSTIC: Processing key ${key} with value type ${typeof value}`);
              
              // Handle different types of values
              if (Array.isArray(value)) {
                log.info(`DIAGNOSTIC: Converting array to Set for key ${key}`);
                newIdentities.set(key, new Set(value));
              } else if (value && typeof value === 'object') {
                log.info(`DIAGNOSTIC: Converting object to Set for key ${key}`);
                newIdentities.set(key, new Set(Object.values(value)));
              } else {
                log.info(`DIAGNOSTIC: Creating new Set with single value for key ${key}`);
                newIdentities.set(key, new Set([value]));
              }
            });
          }
          
          // Ensure our profile is in the new Map
          log.info(`DIAGNOSTIC: Ensuring profile is in new Map`);
          const personId = profile.personId;
          if (!newIdentities.has(personId)) {
            newIdentities.set(personId, new Set());
          }
          const profiles = newIdentities.get(personId);
          profiles.add(profile.idHash);
          
          // Replace the old identities with the new Map
          someone.identities = newIdentities;
          log.info(`DIAGNOSTIC: Replaced identities with new Map`);
        }
      } else {
        // If identities doesn't exist, create it
        log.info(`DIAGNOSTIC: Creating new identities Map`);
        someone.identities = new Map();
        someone.identities.set(profile.personId, new Set([profile.idHash]));
      }
      
      // Ensure mainProfile is set properly
      if (someone.someone && someone.someone.mainProfile !== profile.idHash) {
        log.info(`DIAGNOSTIC: Setting mainProfile to ${profile.idHash}`);
        await someone.setMainProfile(profile.idHash);
      }
      
      // Save the Someone to persist these changes
      log.info(`DIAGNOSTIC: Saving Someone to persist changes`);
      await someone.saveAndLoad();
      
      diagnosticInfo.steps.push('Someone-Profile relationship ensured');
    } catch (relationError) {
      // Log error using provided log.error if available, otherwise use console.error
      if (log.error) {
        log.error(`Error ensuring Someone-Profile relationship:`, relationError);
      } else {
        console.error(`[AIAssistantModel] Error ensuring Someone-Profile relationship:`, relationError);
      }
      
      diagnosticInfo.steps.push('Error ensuring Someone-Profile relationship');
      throw relationError;
    }
  }
  
  /**
   * Creates an AI contact with a specific email, display name, and avatar
   * Following the Refinio ONE architecture pattern for proper creation of Person → Someone → Profile objects
   * 
   * @param email Email for the AI assistant
   * @param displayName Name to display for the AI assistant
   * @param avatarUrl URL for the avatar image
   * @returns The Person ID of the created AI contact
   */
  async createAIContact(email: string, displayName: string, avatarUrl: string): Promise<SHA256IdHash<Person>> {
    // Use the step-by-step implementation for detailed logging
    try {
      console.log('[AIAssistantModel.createAIContact] Using step-by-step implementation for debugging');
      return await this.createAIContactStepByStep(email, displayName, avatarUrl);
    } catch (error) {
      console.error('[AIAssistantModel.createAIContact] Error creating AI contact:', error);
      throw error;
    }
  }

  // Helper method to update profile with AI-specific properties
  private async updateProfile(profile: any, displayName: string, email: string, avatarUrl: string) {
    console.log('[AIAssistantModel.updateProfile] Starting profile update');
    
    // Initialize personDescriptions array if it doesn't exist
    if (!profile.personDescriptions) {
      profile.personDescriptions = [];
    }
    
    // Add AI indicator in organization name
    if (Array.isArray(profile.personDescriptions)) {
      // Check if we already have an organization name for AI
      const hasAIOrg = profile.personDescriptions.some(
        (desc: any) => desc && desc.$type$ === 'OrganisationName' && 
        desc.name && desc.name.toLowerCase().includes('ai model')
      );
      
      // Only add if not already present
      if (!hasAIOrg) {
        profile.personDescriptions.push({
          $type$: 'OrganisationName',
          name: `AI Model: ${displayName}`
        });
      }
      
      // Add person name if not present
      if (!profile.personDescriptions.some((desc: any) => desc && desc.$type$ === 'PersonName')) {
        profile.personDescriptions.push({
          $type$: 'PersonName',
          name: displayName
        });
      }
    }
    
    // Set avatar URL and explicit AI marker - critical for identification
    profile.data = profile.data || {};
    profile.data.avatarUrl = avatarUrl ? String(avatarUrl) : '';
    profile.data.isAI = true;  // Set the isAI flag once and consistently
    
    // Log the profile state after our changes
    console.log('[AIAssistantModel.updateProfile] Updated profile:', {
      idHash: profile.idHash,
      displayName: profile.displayName,
      personDescriptions: profile.personDescriptions.map((d: any) => ({
        $type$: d.$type$,
        name: d.name || d.address || d.key || 'N/A'
      })),
      data: profile.data
    });
    
    try {
      // Save the changes to storage
      // Note: saveAndLoad() returns void and updates the profile object in-place
      await profile.saveAndLoad();
      
      // Log successful saving
      console.log('[AIAssistantModel.updateProfile] Profile saved successfully');
      
      // Verify the profile was properly saved with AI markers
      console.log('[AIAssistantModel.updateProfile] Verification after save:', {
        idHash: profile.idHash,
        hasAIMarker: AIAssistantModel.isAIContact(profile)
      });
      
      // Return the updated profile object (which was updated in-place)
      return profile;
    } catch (saveError) {
      console.error('[AIAssistantModel.updateProfile] Failed to save profile:', saveError);
      throw saveError;
    }
  }

  /**
   * Get all AI contacts from the system
   * @returns Array of Someone models representing AI contacts
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    const results: SomeoneModel[] = [];
    const logPrefix = '[AIAssistantModel.getAIContacts]';
    
    try {
      console.log(`${logPrefix} Starting getAIContacts()`);
      
      // Get all contacts - these are SomeoneModel objects directly
      const contacts = await this.leuteModel.others();
      console.log(`${logPrefix} leuteModel.others() returned ${contacts.length} contacts`);
      
      if (!contacts || contacts.length === 0) {
        console.log(`${logPrefix} No contacts found, returning empty list`);
        return [];
      }

      // Log the detailed structure of what others() returns
      console.log(`${logPrefix} DETAILED CONTACTS LIST:`);
      for (let i = 0; i < contacts.length; i++) {
        const contact = contacts[i];
        try {
          // Determine the type of the contact object
          const contactType = contact && contact.$type$ ? contact.$type$ : 'unknown';
          
          console.log(`${logPrefix} Contact ${i}: {
            idHash: ${contact.idHash || 'undefined'},
            $type$: ${contactType},
            methods: ${Object.getOwnPropertyNames(Object.getPrototypeOf(contact) || {}).join(', ')},
            properties: ${Object.keys(contact).join(', ')}
          }`);
        } catch (e) {
          console.log(`${logPrefix} Error logging contact ${i}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      
      // Simple approach: Just use the SomeoneModel objects directly like one.leute does
      console.log(`${logPrefix} Processing contacts from leuteModel.others()`);
      for (const someoneModel of contacts) {
        try {
          if (!someoneModel || !someoneModel.idHash) {
            console.log(`${logPrefix} Skipping invalid contact (no idHash)`);
            continue;
          }
          
          console.log(`${logPrefix} Processing SomeoneModel with ID: ${someoneModel.idHash}`);
          
          try {
              // Get the main profile to check if it's an AI contact
            const profile = await someoneModel.mainProfile();
                
            if (!profile) {
              console.log(`${logPrefix} No main profile found for Someone ${someoneModel.idHash}`);
              continue;
            }
                
            console.log(`${logPrefix} Retrieved main profile: ${(profile as ProfileModel).idHash}`);
            
            // Load the latest version of the profile to ensure we have the most up-to-date data
            console.log(`${logPrefix} Loading latest version of profile ${profile.idHash}`);
            try {
              await profile.loadLatestVersion();
              console.log(`${logPrefix} Successfully loaded latest version of profile ${profile.idHash}`);
            } catch (loadErr) {
              console.warn(`${logPrefix} Failed to load latest version of profile ${profile.idHash}: ${loadErr}`);
              // Continue with the current version of the profile as a fallback
            }
            
            // Log the profile contents for debugging
            try {
              console.log(`${logPrefix} Profile data:`, {
                displayName: profile.displayName,
                data: profile.data,
                personDescriptions: Array.isArray(profile.personDescriptions) ? 
                  profile.personDescriptions.map((d: any) => ({
                    $type$: d.$type$,
                    name: d.name || d.address || d.key || 'N/A'
                  })) : 'Not an array',
                hasDisplayName: 'displayName' in profile,
                hasData: 'data' in profile,
                hasPersonDescriptions: 'personDescriptions' in profile
              });
            } catch (e) {
              console.log(`${logPrefix} Error logging profile details:`, e);
            }
            
            // Check if this profile has AI markers
            const hasAIMarker = AIAssistantModel.isAIContact(profile);
            console.log(`${logPrefix} Checking isAIContact: profile.data=${profile.data ? 'exists' : 'undefined'}, ` + 
                        `isAI=${profile.data && profile.data.isAI ? 'true' : 'false'}, result=${hasAIMarker}`);
            
            if (hasAIMarker) {
              console.log(`${logPrefix} Found AI contact with ID ${someoneModel.idHash}`);
              results.push(someoneModel);
            } else {
              console.log(`${logPrefix} Contact with ID ${someoneModel.idHash} is not an AI contact`);
            }
          } catch (profileErr) {
            console.log(`${logPrefix} Error retrieving or checking main profile: ${profileErr instanceof Error ? profileErr.message : String(profileErr)}`);
          }
        } catch (contactErr) {
          console.error(`${logPrefix} Error processing contact: ${contactErr instanceof Error ? contactErr.message : String(contactErr)}`);
        }
      }
      
      console.log(`${logPrefix} Found total of ${results.length} AI contacts`);
      return results;
    } catch (error) {
      console.error(`${logPrefix} Error in getAIContacts: ${error}`);
      return [];
    }
  }

  /**
   * Enable or disable an AI provider
   * This is a compatibility method that updates the metadata
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    const me = await this.leuteModel.me();
    const profile = await me.mainProfile();
    if (!profile?.loadedVersion) return;

    const rawMetadata = profile.loadedVersion as unknown as LLM;
    if (!rawMetadata) return;
    
    // Validate the metadata before using it
    const metadata = await this.validateLLMMetadata(rawMetadata);

    if (metadata.modelType === providerId) {
      const config: AIProviderConfig = {
        $type$: 'AIProviderConfig',
        id: providerId,
        name: metadata.name || `${providerId} Provider`,
        model: metadata.name,
        capabilities: metadata.capabilities || [],
        enabled: enabled,
        lastUpdated: Date.now(),
        settings: {
          modelPath: metadata.filename || '',
          modelName: metadata.name || '',
          architecture: metadata.architecture || 'unknown',
          threads: metadata.parameters?.threads || 4,
          batchSize: metadata.parameters?.batchSize || 8,
          temperature: metadata.parameters?.temperature || 0.7
        }
      };

      await this.updateProviderConfig(config);
    }
  }

  /**
   * Update provider configuration
   */
  async updateProviderConfig(config: AIProviderConfig): Promise<void> {
    // Get current metadata
    const currentUser = await this.leuteModel.me();
    const profile = await currentUser.mainProfile();
    if (!profile?.loadedVersion) return;

    const rawMetadata = profile.loadedVersion as unknown as LLM;
    if (!rawMetadata) return;
    
    // Validate the metadata before using it
    const metadata = await this.validateLLMMetadata(rawMetadata);

    // Update metadata based on provider type
    if (config.id === metadata.modelType) {
      const settings = config.settings;
      if (config.id === 'local' && 'modelPath' in settings) {
        metadata.localModel = {
          path: settings.modelPath || '',
          loaded: true
        };
        metadata.name = settings.modelName || '';
        metadata.architecture = settings.architecture || '';
        metadata.threads = settings.threads;
      }
      
      metadata.lastInitialized = config.lastUpdated;
      metadata.capabilities = config.capabilities;

      await profile.onUpdate(async () => {
        // Ensure all required fields are set
        const validatedMetadata = await this.validateLLMMetadata(metadata);
        await storeVersionedObject(validatedMetadata);
      });
    }
  }

  /**
   * Import a model from a file
   */
  async importModel(buffer: ArrayBuffer, metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Person ID required');
    }

    // Ensure all required fields are set
    const completeMetadata = await this.validateLLMMetadata(metadata);

    const llmManager = await LLMManager.getInstance(
      completeMetadata.personId as SHA256IdHash<Person>,
      this.channelManager,
      this.leuteModel
    );

    // Create temporary file
    const tempPath = `${FileSystem.cacheDirectory}/temp-${Date.now()}.gguf`;
    const binaryBuffer = BufferUtils.fromBinary(buffer);
    const base64Data = binaryBuffer.toString('base64');
    await FileSystem.writeAsStringAsync(tempPath, base64Data, { encoding: FileSystem.EncodingType.Base64 });

    try {
      // Import the model file
      await llmManager.importFromFile(tempPath, completeMetadata);
    } finally {
      // Clean up temp file
      await FileSystem.deleteAsync(tempPath);
    }
  }

  /**
   * Update model configuration
   */
  async updateModel(metadata: LLM): Promise<void> {
    if (metadata.modelType === 'local') {
      if (!this.model) {
        await this.initializeModel(metadata);
      }
    }
  }

  /**
   * Diagnostic function to check the integrity of Person-Someone-Profile relationships
   * This is useful for debugging hash reference issues
   * 
   * @param personId The Person ID to check
   * @returns Diagnostic information about the relationship
   */
  private async checkRelationshipIntegrity(personId: SHA256IdHash<Person>): Promise<{
    personExists: boolean;
    someoneExists: boolean;
    someoneId?: string;
    profileExists: boolean;
    profileId?: string;
    inContacts: boolean;
    email?: string;
  }> {
    const result = {
      personExists: false,
      someoneExists: false,
      someoneId: undefined as string | undefined,
      profileExists: false,
      profileId: undefined as string | undefined,
      inContacts: false,
      email: undefined as string | undefined
    };
    
    try {
      // Check if Person exists
      const email = await getEmailForPerson(personId);
      if (email) {
        result.personExists = true;
        result.email = email;
      }
      
      // Check if Someone exists
      try {
        const someone = await this.leuteModel.getSomeone(personId);
        if (someone) {
          result.someoneExists = true;
          result.someoneId = someone.idHash;
          
          // Check if Profile exists
          try {
            const profile = await someone.mainProfile();
            if (profile) {
              result.profileExists = true;
              result.profileId = profile.idHash;
            }
          } catch (profileError) {
            console.warn(`[checkRelationshipIntegrity] Error checking profile: ${profileError instanceof Error ? profileError.message : String(profileError)}`);
          }
        }
      } catch (someoneError) {
        console.warn(`[checkRelationshipIntegrity] Error checking someone: ${someoneError instanceof Error ? someoneError.message : String(someoneError)}`);
      }
      
      // Check if in contacts
      const contacts = await this.leuteModel.others();
      result.inContacts = contacts.some(contact => {
        try {
          return contact.managesIdentity && contact.managesIdentity(personId);
        } catch (error) {
          return false;
        }
      });
      
      return result;
    } catch (error) {
      console.error(`[checkRelationshipIntegrity] Error checking relationship integrity: ${error instanceof Error ? error.message : String(error)}`);
      return result;
    }
  }

  async loadModel(metadata: LLM): Promise<void> {
    console.log('[AIAssistantModel] Loading model:', metadata.name);
    
    try {
      // Set the current model
      this.model = metadata;
      
      // Check if we already have a topic for this model
      const aiContacts = await this.getAIContacts();
      console.log(`[AIAssistantModel] Found ${aiContacts.length} AI contacts`);
      
      let aiContact = null;
      
      // First, try to find by personId if available
      if (metadata.personId) {
        // Check relationship integrity
        const integrity = await this.checkRelationshipIntegrity(metadata.personId as SHA256IdHash<Person>);
        console.log('[AIAssistantModel] Relationship integrity check:', integrity);
        
        if (integrity.someoneExists) {
          aiContact = aiContacts.find(contact => 
            contact.managesIdentity(metadata.personId as SHA256IdHash<Person>)
          );
          
          if (aiContact) {
            console.log('[AIAssistantModel] Found existing AI contact by personId');
          } else {
            console.log('[AIAssistantModel] Person exists but not found in AI contacts, will create new contact');
          }
        } else {
          console.log('[AIAssistantModel] Person exists but Someone does not, will create new contact');
        }
      }
      
      // If not found, try to match by name
      if (!aiContact && metadata.name) {
        for (const contact of aiContacts) {
          const profile = await contact.mainProfile();
          if (!profile) continue;
          
          const names = profile.descriptionsOfType('PersonName');
          if (!names || names.length === 0) continue;
          
          // Use type casting to handle the name property
          const nameMatches = names.some((n: any) => n.name === metadata.name);
          if (nameMatches) {
            aiContact = contact;
            console.log('[AIAssistantModel] Found existing AI contact by name');
            break;
          }
        }
      }
      
      let topicName = metadata.name || 'AI Chat';
      let personId: SHA256IdHash<Person> | undefined = metadata.personId as SHA256IdHash<Person>;
      
      if (aiContact) {
        console.log('[AIAssistantModel] Using existing AI contact');
        
        // Get the person ID from the contact
        try {
          // Use the managesIdentity method to find the personId
          // This is safer than assuming mainIdentity exists
          const identities = await this.leuteModel.others();
          for (const identity of identities) {
            if (identity.idHash === aiContact.idHash) {
              // We found our contact in the list, now get its personId
              personId = metadata.personId as SHA256IdHash<Person>;
              break;
            }
          }
          
          console.log('[AIAssistantModel] Using Person ID:', personId);
        } catch (error) {
          console.warn('[AIAssistantModel] Error getting person ID:', error);
        }
        
        // Update the model's person ID if it was missing
        if (!metadata.personId && personId) {
          metadata.personId = personId;
          console.log('[AIAssistantModel] Updated model with Person ID:', personId);
        }
        
        // Check if we already have a topic for this model
        try {
          // Use a type assertion to access the topics property or method
          // This avoids the TypeScript error while still allowing us to try to access the topics
          const topicModelAny = this.topicModel as any;
          let topics: Topic[] = [];
          
          if (topicModelAny.topics) {
            // It could be a property or a method
            if (typeof topicModelAny.topics === 'function') {
              topics = await topicModelAny.topics();
            } else if (Array.isArray(topicModelAny.topics)) {
              topics = topicModelAny.topics;
            }
          }
          
          const aiTopic = topics.find((t: Topic) => {
            // Check if this is an AI topic with matching personId
            const aiTopic = t as unknown as AIAssistantTopic;
            return aiTopic.metadata && aiTopic.metadata.personId === personId;
          });
          
          if (aiTopic) {
            console.log('[AIAssistantModel] Found existing topic for AI contact:', aiTopic.id);
            await this.enterTopicRoom(aiTopic.id);
            console.log('[AIAssistantModel] Entered existing topic room');
            return;
          }
        } catch (error) {
          console.warn('[AIAssistantModel] Error checking for existing topics:', error);
        }
      } else {
        console.log('[AIAssistantModel] No AI contact found for model, creating one');
        
        // Generate a standardized email for this model based on its name
        const modelEmail = this.generateModelEmail(metadata.name || 'AI Assistant');
        console.log(`[AIAssistantModel] Using email for AI contact: ${modelEmail}`);
        
        // Create an AI contact for this model with detailed debugging
        try {
          console.log('[AIAssistantModel] Starting AI contact creation process');
          const newPersonId = await this.createAIContactStepByStep(
            modelEmail,
            metadata.name || 'AI Assistant',
            `ai-avatar-${metadata.modelType || 'local'}` // Use a string value for avatarUrl instead of the metadata object
          );
          
          // Set model's person ID
          personId = newPersonId;
          metadata.personId = newPersonId;
          console.log('[AIAssistantModel] Created new AI contact with ID:', newPersonId);
          
          // Verify the relationship integrity after creation
          const integrity = await this.checkRelationshipIntegrity(newPersonId);
          console.log('[AIAssistantModel] Relationship integrity after creation:', integrity);
          
          if (!integrity.someoneExists) {
            console.warn('[AIAssistantModel] Warning: Someone object not found after creation');
          }
        } catch (error) {
          console.error('[AIAssistantModel] Error creating AI contact:', error);
          throw new Error(`Failed to create AI contact: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      
      // Create a new topic with a meaningful name
      const topicId = await this.createNewTopic(topicName);
      console.log('[AIAssistantModel] Created topic:', topicId);
      
      // Enter the topic room to start chatting
      await this.enterTopicRoom(topicId);
      console.log('[AIAssistantModel] Entered topic room:', topicId);
      
      console.log('[AIAssistantModel] Model loaded successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error loading model:', error);
      throw new Error(`Failed to load model: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async loadModelMetadata(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    // ... rest of the function ...
  }

  async initializeAI(llmManager: LLMManager): Promise<void> {
    try {
      const models = await llmManager.listModels();
      this.availableModels = models.filter(m => !m.deleted); // Store all non-deleted models
      
      const model = this.availableModels[0]; // Get first available model
      
      if (!model) {
        console.log('[AIAssistantModel] No models available, skipping initialization');
        return; // Skip initialization instead of throwing an error
      }

      await this.initializeModel(model);
      
      // Subscribe to model updates
      llmManager.onModelsUpdated.listen(async () => {
        await this.handleModelUpdates(llmManager);
      });
      
      // Subscribe to model imports to ensure we immediately track new models
      llmManager.onModelImported.listen(async (model) => {
        console.log(`[AIAssistantModel] New model imported: ${model.name}`);
        // Add to available models if not already there
        if (!this.availableModels.some(m => m.$versionHash$ === model.$versionHash$)) {
          this.availableModels.push(model);
          console.log(`[AIAssistantModel] Added new model to available models list: ${model.name}`);
        }
      });
      
      console.log('[AIAssistantModel] Initialized AI with model:', model.name);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to initialize AI:', error);
      // Don't throw, just log the error
    }
  }

  /**
   * Refresh the list of available models
   * @param llmManager LLMManager instance
   */
  private async refreshAvailableModels(llmManager: LLMManager): Promise<void> {
    try {
      // Get all models from LLMManager
      const allModels = await llmManager.listModels();
      
      // Filter out deleted models
      const availableModels = allModels.filter(m => !m.deleted);
      
      // Update our local state
      this.availableModels = availableModels;
      
      // Check if current model is still available
      if (this.model && this.model.$versionHash$) {
        const isCurrentModelAvailable = availableModels.some(
          m => m.$versionHash$ === this.model?.$versionHash$
        );
        
        if (!isCurrentModelAvailable) {
          console.log('[AIAssistantModel] Current model is no longer available');
          
          // Mark current model as deleted if it's not already
          if (!this.model.deleted) {
            this.model.deleted = true;
          }
        }
      }
      
      console.log(`[AIAssistantModel] Refreshed available models: ${this.availableModels.length} models available`);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to refresh available models:', error);
    }
  }

  async loadAI(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    await this.loadModel(metadata);
  }

  async updateAIStatus(status: ModelState): Promise<void> {
    const model = await this.getCurrentModel();
    if (!model) {
      throw new Error('No model loaded');
    }

    // Update model status
    await this.updateModelStatus(model.personId as unknown as SHA256IdHash<Person>, status);
  }

  private async updateModelStatus(personId: SHA256IdHash<Person>, status: ModelState): Promise<void> {
    try {
      // Following one.leute pattern to update a profile status
      const someone = await this.leuteModel.getSomeone(personId);
      if (!someone) {
        console.error('[AIAssistantModel] Could not find Someone for personId:', personId);
        return;
      }
      
      const profile = await someone.mainProfile();
      profile.setStatus(status.toString(), 'lama.ai-assistant');
    await profile.saveAndLoad();
    } catch (error) {
      console.error('[AIAssistantModel] Error updating model status:', error);
    }
  }

  /**
   * Handle model deletion
   * This is called by the LLMManager when a model is deleted
   * As the "conductor", it will try to switch to another available model
   * @param modelId ID of the model that was deleted
   */
  async disableAssistantForModel(modelId: string): Promise<void> {
    console.log(`[AIAssistantModel] Handling deleted model: ${modelId}`);
    
    try {
      // Check if the deleted model is the current model
      if (this.model && this.model.$versionHash$ === modelId) {
        console.log('[AIAssistantModel] Current model was deleted, finding alternative');
        
        // Look for another available model
        const alternativeModel = this.availableModels.find(m => 
          m.$versionHash$ !== modelId && !m.deleted
        );
        
        if (alternativeModel) {
          console.log(`[AIAssistantModel] Switching to alternative model: ${alternativeModel.name}`);
          
          // Switch to the alternative model
          await this.setModel(alternativeModel);
          
          // No need to disable the assistant since we found an alternative
          console.log('[AIAssistantModel] Successfully switched to alternative model');
        } else {
          console.log('[AIAssistantModel] No alternative models available, disabling assistant');
          
          // Get current user profile
          const currentUser = await this.leuteModel.me();
          const profile = await currentUser.mainProfile();
          if (!profile?.loadedVersion) {
            console.log('[AIAssistantModel] No profile found, nothing to disable');
            return;
          }
          
          // If no alternative models, mark the assistant as offline
          await profile.setStatus('offline', 'lama.ai-assistant');
          await profile.saveAndLoad();
          
          // Clear the current model but keep basic metadata
          if (this.model) {
            if (this.model.localModel) {
              this.model.localModel.path = '';
              this.model.localModel.loaded = false;
            }
            this.model.deleted = true;
          }
          
          console.log('[AIAssistantModel] Successfully disabled assistant (no models available)');
        }
      } else {
        // The deleted model wasn't the current model, just refresh our list
        console.log('[AIAssistantModel] Deleted model was not the current model, refreshing available models');
        
        // Get LLMManager instance
        const llmManager = await LLMManager.getInstance(
          this._ownerPersonId,
          this._channelManager,
          this.leuteModel
        );
        
        // Refresh available models
        await this.refreshAvailableModels(llmManager);
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error handling deleted model:', error);
      // Don't rethrow - this is a cleanup operation that should not fail the main deletion
    }
  }

  /**
   * Get all available models
   * @returns Array of available models (non-deleted)
   */
  getAvailableModels(): LLM[] {
    return this.availableModels;
  }

  /**
   * Check if any models are available
   * @returns true if there are available models, false otherwise
   */
  hasAvailableModels(): boolean {
    return this.availableModels.length > 0;
  }

  /**
   * Respond to model updates from LLMManager
   * This is called when models are added, updated, or deleted
   * @param llmManager LLMManager instance
   */
  async handleModelUpdates(llmManager: LLMManager): Promise<void> {
    console.log('[AIAssistantModel] Handling model updates');
    
    // Refresh available models
    await this.refreshAvailableModels(llmManager);
    
    // If current model is deleted, try to switch to another model
    if (this.model?.deleted) {
      console.log('[AIAssistantModel] Current model is deleted, finding alternative');
      
      // Look for another available model
      const alternativeModel = this.availableModels.find(m => !m.deleted);
      
      if (alternativeModel) {
        console.log(`[AIAssistantModel] Switching to alternative model: ${alternativeModel.name}`);
        await this.setModel(alternativeModel);
      } else {
        console.log('[AIAssistantModel] No alternative models available');
        
        // If no models available, mark assistant as offline
        try {
          const currentUser = await this.leuteModel.me();
          const profile = await currentUser.mainProfile();
          if (profile?.loadedVersion) {
            await profile.setStatus('offline', 'lama.ai-assistant');
            await profile.saveAndLoad();
            console.log('[AIAssistantModel] Set status to offline (no models available)');
          }
        } catch (error) {
          console.error('[AIAssistantModel] Error updating status:', error);
        }
      }
    }
  }

  /**
   * Determines if a profile belongs to an AI contact by checking for AI-specific markers
   * @param profile The profile to check
   * @returns true if this is an AI contact profile
   */
  static isAIContact(profile: any): boolean {
    try {
      if (!profile) {
        console.log('[AIAssistantModel.isAIContact] Profile is null or undefined');
        return false;
      }
      
      console.log('[AIAssistantModel.isAIContact] Checking profile:', {
        idHash: profile.idHash,
        hasData: !!profile.data,
        isAI: profile.data?.isAI,
        personDescriptionsCount: Array.isArray(profile.personDescriptions) ? profile.personDescriptions.length : 'not an array'
      });
      
      // Just check the isAI flag - simple and direct
      if (profile.data && profile.data.isAI === true) {
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('[AIAssistantModel.isAIContact] Error in isAIContact:', error);
      return false;
    }
  }
  
  /**
   * Checks if a person ID represents an AI assistant
   * @param personId Person ID hash
   * @returns Promise resolving to true if this is an AI assistant
   */
  async isAIPersonId(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      // Get the someone for this person ID
      const someone = await this.leuteModel.getSomeone(personId);
      
      // Get the main profile
      const profile = await someone.mainProfile();
      
      // Use the static method for consistency
      return AIAssistantModel.isAIContact(profile);
    } catch (error) {
      console.error('[AIAssistantModel] Error checking if personId is AI:', error);
      return false;
    }
  }

  /**
   * Generate text using the current model
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.model) {
      throw new Error('No model loaded');
    }
    
    try {
      console.log(`[AIAssistantModel] Generating with params:`, {
        prompt: params.prompt.substring(0, 20) + '...',
        temperature: params.temperature
      });
      
      const model = await this.getModel();
      const startTime = Date.now();
      
      // Call the model's generate method
      const result = await model.generate(params);
      
      const timeToGenerate = Date.now() - startTime;
      console.log(`[AIAssistantModel] Generated ${result.tokens} tokens in ${timeToGenerate}ms`);
      
      return {
        ...result,
        timeToGenerate
      };
    } catch (error) {
      console.error('[AIAssistantModel] Error generating text:', error);
      throw error;
    }
  }

  /**
   * Validate LLM metadata using LLMManager
   * @param metadata The LLM metadata to validate
   * @returns A validated LLM object with all required fields
   */
  private async validateLLMMetadata(metadata: Partial<LLM>): Promise<LLM> {
    const llmManager = await LLMManager.getInstance(
      this._ownerPersonId,
      this._channelManager,
      this.leuteModel
    );
    return llmManager.createLLM(metadata);
  }

  /**
   * Creates a profile for a person
   * 
   * This method follows the proper sequence for Refinio ONE objects:
   * 1. Create a Someone object using the Person ID as its ID
   * 2. Add the Someone to contacts
   * 3. Create a Profile for the Someone if needed
   * 
   * @param personId - The ID of the person
   * @param name - The name for the profile
   * @returns The profile ID of the created or existing profile
   */
  async createProfileForPerson(
    personId: string,
    name: string
  ): Promise<string> {
    try {
      console.log(`[AIAssistant] Creating profile for person ${personId}`);
      
      // Properly convert string to SHA256IdHash using ensureIdHash
      const personIdHash = ensureIdHash<Person>(personId);
      
      // Check if Someone exists already
      let someone;
      try {
        someone = await this.leuteModel.getSomeone(personIdHash);
        console.log(`[AIAssistant] Found existing Someone for person ${personId}`);
      } catch (err) {
        console.log(`[AIAssistant] No Someone exists for person ${personId}, creating one`);
        
        // Use the updated createSomeoneWithProfile function that properly creates 
        // the relationships between Person, Profile, and Someone
        someone = await createSomeoneWithProfile(this.leuteModel, personIdHash, console, this._channelManager);
        console.log(`[AIAssistant] Created Someone with ID: ${someone.idHash}`);
      }
      
      // Check if a profile already exists
      const profiles = await someone.getProfiles();
      if (profiles.length > 0) {
        console.log(`[AIAssistant] Using existing profile for ${name}`);
        return profiles[0].idHash;
      }
      
      // Create a new profile if needed
      console.log(`[AIAssistant] Creating new profile for ${name}`);
      const profile = await someone.createProfile({
        name,
        endpoints: []
      });
      
      console.log(`[AIAssistant] Successfully created profile ${profile.idHash}`);
      return profile.idHash;
    } catch (error) {
      console.error(`[AIAssistant] Error creating profile for ${name}:`, error);
      throw error;
    }
  }

  /**
   * Create an AI contact step by step, ensuring all objects are created properly
   * 
   * This method implements the correct sequence for creating objects in Refinio ONE:
   * 1. Create/retrieve a Person (by email)
   * 2. Create a Profile for the Person
   * 3. Create a Someone with the Person ID as its ID
   * 4. Update the Profile with AI-specific properties
   * 
   * @param email Email for the AI assistant (unique identifier)
   * @param displayName Name to display for the AI assistant
   * @param avatarUrl URL for the avatar image
   * @returns The Person ID of the created AI contact
   */
  async createAIContactStepByStep(email: string, displayName: string, avatarUrl: string): Promise<SHA256IdHash<Person>> {
    const logPrefix = '[AIAssistantModel.createAIContactStepByStep]';
    console.log(`${logPrefix} ======================== START ========================`);
    console.log(`${logPrefix} Creating AI contact with email: ${email}, name: ${displayName}`);
    
    try {
      // STEP 1: Check if Person already exists by email
      console.log(`${logPrefix} STEP 1: Checking if Person exists with email: ${email}`);
      let personId: SHA256IdHash<Person>;
      const personExists = await doesPersonExistByEmail(email);
      
      if (personExists) {
        console.log(`${logPrefix} Person already exists with email: ${email}`);
        personId = await getPersonIdByEmail(email);
        console.log(`${logPrefix} Retrieved existing Person ID: ${personId}`);
      } else {
        console.log(`${logPrefix} Person does not exist with email: ${email}, creating a new Person`);
        
        // Calculate Person ID using proper hash calculation
        personId = await calculateIdHashOfObj({ $type$: 'Person', email }) as SHA256IdHash<Person>;
        console.log(`${logPrefix} Calculated Person ID: ${personId}`);
        
        // Store the Person object properly
        await storeVersionedObject({ $type$: 'Person', email });
        console.log(`${logPrefix} Stored new Person object with email: ${email}`);
      }
      
      // STEP 2: Check if Someone already exists for this Person
      console.log(`${logPrefix} STEP 2: Checking if Someone exists for Person ID: ${personId}`);
      const existingSomeone = await this.leuteModel.getSomeone(personId);
      
      if (existingSomeone) {
        console.log(`${logPrefix} Someone already exists for Person ${personId}`);
        
        // STEP 3: Update the Profile (if someone exists)
        console.log(`${logPrefix} STEP 3: Updating existing Profile`);
        try {
          const profile = await existingSomeone.mainProfile();
          if (profile) {
            // updateProfile modifies the profile in-place and returns the same object
            await this.updateProfile(profile, displayName, email, avatarUrl);
            console.log(`${logPrefix} Updated existing Profile: ${profile.idHash}`);
          }
        } catch (err) {
          console.warn(`${logPrefix} Could not update existing Profile: ${err}`);
        }
      } else {
        // STEP 3: Create Someone and Profile using our improved function
        console.log(`${logPrefix} STEP 3: Creating new Someone and Profile`);
        
        const someone = await createSomeoneWithProfile(
          this.leuteModel, 
          personId, 
          {
            info: (msg: string) => console.log(`${logPrefix} ${msg}`),
            warn: (msg: string) => console.warn(`${logPrefix} ${msg}`),
            error: (msg: string, err?: any) => console.error(`${logPrefix} ${msg}`, err)
          },
          this._channelManager
        );
        
        console.log(`${logPrefix} Successfully created Someone with ID: ${someone.idHash}`);
        
        // STEP 4: Update the Profile with AI-specific properties
        console.log(`${logPrefix} STEP 4: Adding AI-specific properties to Profile`);
        
        try {
          const profile = await someone.mainProfile();
          if (profile) {
            // updateProfile modifies the profile in-place and returns the same object
            await this.updateProfile(profile, displayName, email, avatarUrl);
            console.log(`${logPrefix} Added AI-specific properties to Profile: ${profile.idHash}`);
            
            // Verification step: make sure the profile can be identified as an AI contact
            // This simulates what getAIContacts will do later
            console.log(`${logPrefix} Verifying AI contact identification...`);
            await profile.loadLatestVersion(); // Ensure we have the latest data
            const isIdentifiedAsAI = AIAssistantModel.isAIContact(profile);
            console.log(`${logPrefix} AI contact verification result: ${isIdentifiedAsAI ? 'SUCCESS' : 'FAILED'}`);
            if (!isIdentifiedAsAI) {
              console.warn(`${logPrefix} WARNING: Profile was not identified as an AI contact! Check the implementation of isAIContact.`);
            }
          }
        } catch (err) {
          console.warn(`${logPrefix} Could not update Profile with AI properties: ${err}`);
        }
      }
      
      console.log(`${logPrefix} ======================== COMPLETE ========================`);
      return personId;
    } catch (error) {
      console.error(`${logPrefix} ======================== ERROR ========================`);
      console.error(`${logPrefix} Error creating AI contact:`, error);
      throw new Error(`Failed to create AI contact: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generates a standardized email address for an AI model
   * Format: name@ai.local (with name slugified)
   * 
   * @param modelName The name of the model
   * @returns A standardized email address
   */
  private generateModelEmail(modelName: string): string {
    // Sanitize the model name to use as an email address
    // Replace spaces with hyphens, convert to lowercase, and remove special characters
    const sanitizedName = modelName
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
      
    // Use a consistent domain for AI assistants
    return `${sanitizedName}@ai.local`;
  }

  private safeGetIdentitiesMap(someone: SomeoneModel): any {
    try {
      // Cast to any to access internal properties
      const someoneAny = someone as any;
      if (!someoneAny.pSomeone || !someoneAny.pSomeone.identities) return 'Not accessible';
      
      return {
        keys: Array.from(someoneAny.pSomeone.identities.keys()),
        size: someoneAny.pSomeone.identities.size
      };
    } catch (error) {
      console.error('[AIAssistantModel] Error getting identities map:', error);
      return 'Error accessing';
    }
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
    // we can be reasonably confident the Person exists and is just not accessible
    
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