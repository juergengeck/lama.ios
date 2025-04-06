/**
 * Contact Utilities
 * 
 * Core utility functions for working with contacts in the ONE system.
 */

import { ModelService } from '../services/ModelService';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from '../@OneObjectInterfaces';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { PersonDescriptionTypes, PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions.js';
import { debug } from './DebugService';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import type { OneVersionedObjectInterfaces } from '@OneObjectInterfaces';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import { AppModel } from '../models/AppModel';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';

// Temporarily remove problematic imports that cause circular references or path issues
// In a production environment, these should be properly defined using the right paths

// Define minimal interfaces for the models we're working with
interface IChannelManager {
  createChannel(channelId: string, owner?: any): Promise<any>;
  getChannelInfo(channelId: string): Promise<any>;
}

interface TopicId {
  id?: string;
  idHash?: string;
  type?: string;
  hash?: string;
}

// Interface for the TopicModel with createGroupTopic method
interface TopicModelWithCreateGroupTopic extends TopicModel {
  createGroupTopic(topicName: string, topicId?: string, channelOwner?: string): Promise<any>;
}

/**
 * Contact utility functions
 * 
 * This file contains utility functions for working with contacts, including:
 * - Creating contacts from LLMs
 * - Creating topics for LLMs
 * - Getting person IDs for LLMs
 * - Normalizing email addresses and model names
 * 
 * IMPORTANT TYPE MISMATCH NOTES:
 * There's a significant mismatch between TypeScript definitions and runtime objects.
 * The ProfileModel definition doesn't match the actual structure of runtime Profile objects.
 * TypeScript errors include:
 * 1. ProfileModel types missing 'data' property that exists at runtime
 * 2. ProfileModel types missing 'name' property that exists at runtime
 * 3. personDescriptions array type mismatch with PersonDescriptionTypes[]
 * 
 * Using @ts-nocheck to bypass TypeScript limitations while preserving runtime behavior.
 * The code works correctly at runtime despite TypeScript errors.
 */

/**
 * Options for contact creation
 */
export interface CreateContactOptions {
  /** Display name for the contact */
  displayName?: string;
  /** Whether this is an AI contact */
  isAI?: boolean;
  /** LLM data for AI contacts */
  llmData?: {
    /** LLM model name */
    name?: string;
    /** LLM provider */
    provider?: string;
    /** LLM type */
    type?: string;
    /** Any additional data */
    [key: string]: any;
  };
}

/**
 * Result of contact creation
 */
export interface CreateContactResult {
  /** ID of the Person object */
  personId: SHA256IdHash<Person>;
  /** ID of the Someone object */
  someoneId: string;
  /** ID of the Profile object */
  profileId: string;
  /** The Profile object itself */
  profile: any;
}

/**
 * Sanitize a topic name and validate it exists
 * @throws {Error} If name is undefined, empty, or contains only whitespace
 */
function sanitizeTopicName(name: string | undefined): string {
  if (typeof name !== 'string') {
    throw new Error(`Topic name must be a string, got ${typeof name}`);
  }
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Topic name cannot be empty or only whitespace');
  }
  return trimmed;
}

/**
 * Generate a topic ID from a name
 * @param name The name to generate a topic ID from
 * @returns A slugified version of the name for use as a topic ID
 */
function generateTopicId(name: string): string {
  return name.toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

/**
 * Slugify a model name consistently for use in IDs and emails
 * This is the CANONICAL way to slugify model names in the system.
 * ALL code paths MUST use this function to ensure content-addressing works.
 * 
 * @param modelName The model name to slugify
 * @returns Consistently slugified name
 */
export function slugifyModelName(modelName: string): string {
  return modelName.toLowerCase().replace(/[^a-z0-9]/g, '-');
}

/**
 * Normalize a model name to an email address format
 * This ensures consistent email generation for model names
 * 
 * @param modelName The model name to normalize
 * @returns Normalized email address
 */
export function normalizeModelNameToEmail(modelName: string): string {
  return `${slugifyModelName(modelName)}@llm.refinio.com`;
}

/**
 * Normalize an email address or model name to a consistent format
 * This function standardizes either emails or model names to be used
 * as identifiers in the contact system
 * 
 * @param emailOrModelName Email address or model name
 * @returns Normalized email or model name
 */
export function normalizeEmailOrModelName(emailOrModelName: string): string {
  // Clean up input
  console.log(`[DEBUG:normalizeEmailOrModelName] Input: "${emailOrModelName}"`);
  const input = (emailOrModelName || '').trim();
  
  // If it's already a valid email address, return it normalized
  if (input.includes('@')) {
    const normalized = input.toLowerCase();
    console.log(`[DEBUG:normalizeEmailOrModelName] Already email, normalized: "${normalized}"`);
    return normalized;
  }
  
  // For model names, use the CANONICAL email normalization function
  // This ensures consistency with getPersonIdForLLM
  return normalizeModelNameToEmail(input);
}

/**
 * Get the Person ID for an email address
 * 
 * @param email Email address
 * @returns The SHA256 hash of the Person ID
 */
export async function getPersonIdByEmail(email: string): Promise<SHA256IdHash<Person>> {
  const normalizedEmail = email.toLowerCase().trim();
  return await calculateIdHashOfObj({ $type$: 'Person', email: normalizedEmail }) as SHA256IdHash<Person>;
}

/**
 * Get Person ID for a model name or email
 * 
 * @param emailOrModelName Email or model name
 * @returns The SHA256 hash of the Person ID
 */
export async function getPersonIdByEmailOrModelName(emailOrModelName: string): Promise<SHA256IdHash<Person>> {
  const normalizedEmail = normalizeEmailOrModelName(emailOrModelName);
  return await calculateIdHashOfObj({ $type$: 'Person', email: normalizedEmail }) as SHA256IdHash<Person>;
}

interface PersonWithEmail extends Person {
  email: string;
  name: string;
}

interface SomeoneInterface extends Someone {
  idHash: SHA256IdHash<Someone>;
  personId: SHA256IdHash<Person>;
  mainProfile: SHA256IdHash<Profile>;
  identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>;
}

/**
 * Validates if a string is a valid SHA256 hash
 */
function isValidSHA256(hash: string): boolean {
  return /^[a-f0-9]{64}$/.test(hash);
}

/**
 * Validates if a hash is a valid SHA256IdHash for a specific type
 * Uses one.core's ensureIdHash under the hood for consistent validation
 */
function isValidIdHashForType<T>(hash: string | undefined, type: string): hash is SHA256IdHash<T> {
  if (!hash) return false;
  try {
    ensureIdHash(hash);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Validates if an object is a valid Person with required fields
 */
function isValidPerson(obj: any): obj is PersonWithEmail {
  return obj && 
    obj.$type$ === 'Person' &&
    typeof obj.email === 'string' &&
    typeof obj.name === 'string';
}

/**
 * Type guard to check if a value is a valid SHA256IdHash
 * Uses one.core's ensureIdHash under the hood for consistent validation
 */
function isValidSHA256IdHash<T>(value: unknown): value is SHA256IdHash<T> {
  if (typeof value !== 'string') return false;
  try {
    ensureIdHash(value);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Creates a new Person object with required fields
 */
function createPersonObject(modelName: string): PersonWithEmail {
  return {
    $type$: 'Person',
    email: normalizeModelNameToEmail(modelName),
    name: modelName
  };
}

/**
 * Safely creates a Person ID hash using one.core utilities
 * Ensures the resulting hash is a valid SHA256IdHash
 */
async function createPersonIdHash(person: PersonWithEmail): Promise<SHA256IdHash<Person> | undefined> {
  try {
    // Use one.core to calculate ID hash
    const hash = await calculateIdHashOfObj(person);
    // Validate and ensure it's a proper SHA256IdHash
    return ensureIdHash(hash) as SHA256IdHash<Person>;
  } catch (error) {
    debug.warn('Error calculating person ID:', error);
    return undefined;
  }
}

export async function getPersonIdForLLM(modelNameOrLLM: string | LLM): Promise<SHA256IdHash<Person> | undefined> {
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  if (!modelName) {
    debug.warn('Model name is required');
    return undefined;
  }

  const person = createPersonObject(modelName);
  return createPersonIdHash(person);
}

/**
 * Create a contact with proper Person, Profile, and Someone objects
 * 
 * @param email Email address for the contact
 * @param leuteModel LeuteModel instance
 * @param options Additional options for contact creation
 * @returns Created contact information
 */
export async function createContact(
  email: string,
  leuteModel: any,
  options: CreateContactOptions = {}
): Promise<CreateContactResult> {
  // Normalize the email for consistency
  console.log(`[DEBUG:createContact] Input email or name: "${email}"`);
  const normalizedEmail = normalizeEmailOrModelName(email);
  console.log(`[DEBUG:createContact] Normalized email: "${normalizedEmail}"`);
  
  // 1. Create Person object with email
  const personObj = { $type$: 'Person', email: normalizedEmail };
  await storeVersionedObject(personObj);
  const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
  console.log(`[DEBUG:createContact] Calculated personId: ${personId}`);
  
  // 2. Check for existing Someone
  const existingSomeone = await leuteModel.getSomeone(personId);
  
  if (existingSomeone) {
    console.log(`[DEBUG:createContact] Found existing Someone for personId: ${personId}`);
    const profile = await existingSomeone.mainProfile();
    return {
      personId,
      someoneId: existingSomeone.idHash,
      profileId: profile.idHash,
      profile
    };
  }
  
  // 3. Create descriptor objects
  const descriptors: PersonDescriptionTypes[] = [];
  
  // Name descriptor
  descriptors.push({
    $type$: 'PersonName',
    name: options.displayName || normalizedEmail.split('@')[0]
  });
  
  // Organization descriptor for AI contacts
  if (options.isAI) {
    descriptors.push({
      $type$: 'OrganisationName',
      name: 'AI Model'
    });
  }
  
  // 4. Create Profile with descriptors
  const profile = await ProfileModel.constructWithNewProfile(
    personId,
    personId,
    'default',
    [], // Empty communication endpoints
    descriptors // Pass descriptor objects directly
  );
  
  // Store AI-specific data if needed
  if (options.isAI && options.llmData) {
    await profile.loadLatestVersion();
    profile.personDescriptions = profile.personDescriptions || [];
    
    // Add AI data as a PersonStatus description
    const aiStatus: PersonStatus = {
      $type$: 'PersonStatus',
      value: JSON.stringify({
        isAI: true,
        modelName: options.llmData.name || '',
        provider: options.llmData.provider || '',
        type: options.llmData.type || ''
      }),
      timestamp: Date.now(),
      location: 'ai-metadata'
    };
    
    profile.personDescriptions.push(aiStatus);
  }
  
  await profile.saveAndLoad();
  
  // 5. Create Someone
  const someone = await (SomeoneModel as any).constructWithNewSomeone(
    personId,
    profile.idHash
  );
  
  await someone.saveAndLoad();
  
  // 6. Add Someone to contacts
  await leuteModel.addSomeoneElse(someone.idHash);
  
  return {
    personId,
    someoneId: someone.idHash,
    profileId: profile.idHash,
    profile
  };
}

/**
 * Create a contact for an LLM model
 * 
 * @param leuteModel LeuteModel instance
 * @param topicModel TopicModel instance (optional)
 * @param llmId LLM model ID or Person ID
 * @param llmName LLM model display name
 * @param shouldCreateTopic Whether to create a topic for this contact
 * @param topicName Optional topic name override
 * @param onModelImported Optional callback for when model import is complete
 * @returns The ID of the Someone object created
 */
export async function createContactForLLM(
  leuteModel: LeuteModel,
  topicModel: any,
  llmId: string,
  llmName: string,
  shouldCreateTopic: boolean = false,
  topicName?: string,
  onModelImported?: () => void
): Promise<string> {
  // Validate inputs
  if (!llmName) {
    console.error(`[createContactForLLM] Missing model name, cannot create contact`);
    throw new Error('Model name is required to create a contact');
  }

  console.log(`[createContactForLLM] Creating contact for ${llmName} with ID ${llmId}`);
  
  // Step 1: Get canonical personId 
  const personId = await getPersonIdForLLM(llmName);
  if (!personId) {
    throw new Error('Failed to generate person ID for LLM');
  }
  
  // Step 2: Check if contact already exists
  const existing = await leuteModel.getSomeone(personId);
  if (existing) {
    console.log(`[createContactForLLM] Found existing contact for ${llmName}`);
    
    // Create a topic if requested
    if (shouldCreateTopic && topicModel) {
      console.log(`[createContactForLLM] Creating topic for existing contact ${llmName}`);
      
      // Generate topic name
      const sanitizedTopicName = (topicName || `Chat with ${llmName}`).trim();
      
      await createTopic(sanitizedTopicName, llmId);
    }
    
    // Notify that model import is complete
    if (onModelImported) {
      onModelImported();
    }
    
    return existing.idHash;
  }
  
  // Step 3: Create a new profile for the person
  console.log(`[createContactForLLM] Creating new profile for ${llmName}`);
  const profile = await ProfileModel.constructWithNewProfile(
    personId,                 // personId
    personId,                 // owner (same as personId for LLMs)
    'default',                // profileId
    [],                       // communicationEndpoints (empty array)
    [{ $type$: 'PersonName', name: llmName }] // personDescriptions with name
  );
  
  // Step 4: Create a Someone object for this profile
  console.log(`[createContactForLLM] Creating Someone object for ${llmName}`);
  const someone = await SomeoneModel.constructWithNewSomeone(
    personId as string,       // personId 
    profile.idHash  // profileId
  );
  
  // Step 5: Add the Someone to contacts
  await leuteModel.addSomeoneElse(someone.idHash);
  
  // Step 6: Create a topic if requested
  if (shouldCreateTopic && topicModel) {
    console.log(`[createContactForLLM] Creating topic for new contact ${llmName}`);
    
    // Generate deterministic topic ID
    const topicId = `chat-with-${llmName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
    
    try {
      // Create topic with standardized name and ID
      const sanitizedTopicName = (topicName || `Chat with ${llmName}`).trim();
      
      // Use the createTopic utility function that handles the full creation sequence
      console.log(`[createContactForLLM] Creating topic with name "${sanitizedTopicName}" and ID "${topicId}"`);
      await createTopic(sanitizedTopicName, topicId);
    } catch (error) {
      console.error(`[createContactForLLM] Error creating topic:`, error);
      // Don't rethrow - continue without a topic
    }
  }
  
  // Notify that model import is complete
  if (onModelImported) {
    onModelImported();
  }
  
  return someone.idHash;
}

/**
 * Create a topic with the given name and optional ID
 * @param name The name of the topic (required)
 * @param initialTopicId Optional topic ID, will be generated if not provided
 * @param llmSettings Optional LLMSettings object to post as a welcome message for audit purposes
 * @returns The topic ID
 * @throws {Error} If name is undefined, empty, or contains only whitespace
 */
export async function createTopic(
  name: string | undefined, 
  initialTopicId?: string,
  llmSettings?: any
): Promise<string> {
  if (!name) {
    throw new Error('Topic name parameter is required');
  }

  // This will throw if name is invalid
  const sanitizedName = sanitizeTopicName(name);
  const generatedId = initialTopicId || generateTopicId(sanitizedName);

  // Get the model instance
  const model = ModelService.getModel();
  if (!model?.topicModel) {
    throw new Error('Topic model not available');
  }

  try {
    // First, check if the topic already exists
    const existingTopic = await model.topicModel.topics.queryById(generatedId);
    if (existingTopic) {
      console.log(`[createTopic] Topic ${generatedId} already exists, skipping creation`);
      return generatedId;
    }

    // CRITICAL FIX: Explicitly create the channel first before creating the topic
    // This ensures the channel exists before we try to enter the topic room
    if (model.channelManager) {
      console.log(`[createTopic] Explicitly creating channel with ID "${generatedId}"`);
      try {
        await model.channelManager.createChannel(generatedId);
        // Add a small delay to ensure channel creation completes
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (error) {
        console.log(`[createTopic] Channel may already exist: ${error}`);
        // Continue - we'll try to create the topic anyway
      }
    }

    // Create the topic (creates channel with null head)
    console.log(`[createTopic] Creating group topic with name "${sanitizedName}" and ID "${generatedId}"`);
    const topic = await (model.topicModel as TopicModelWithCreateGroupTopic).createGroupTopic(sanitizedName, generatedId);
    if (!topic) {
      throw new Error('Failed to create topic');
    }

    // Add a small delay to ensure topic creation completes
    await new Promise(resolve => setTimeout(resolve, 100));

    // Enter the topic room - this will create the channel if it doesn't exist
    console.log(`[createTopic] Entering topic room ${generatedId}`);
    let topicRoom;
    try {
      topicRoom = await model.topicModel.enterTopicRoom(generatedId);
      if (!topicRoom) {
        throw new Error('Failed to enter topic room');
      }
    } catch (error) {
      console.warn(`[createTopic] First attempt to enter topic room failed: ${error}`);
      // Try one more time after a brief delay
      await new Promise(resolve => setTimeout(resolve, 200));
      console.log(`[createTopic] Trying again to enter topic room ${generatedId}`);
      topicRoom = await model.topicModel.enterTopicRoom(generatedId);
      if (!topicRoom) {
        throw new Error('Failed to enter topic room on second attempt');
      }
    }

    // Send an initial welcome message to initialize the channel and trigger storage events
    console.log(`[createTopic] Sending initial welcome message to initialize channel`);
    await topicRoom.sendMessage("Topic created");

    // CRITICAL: Wait for the storage event to complete
    // This ensures the channel is properly initialized before we try to post anything else
    console.log(`[createTopic] Waiting for channel initialization to complete`);
    await new Promise<void>((resolve) => {
      if (!model.channelManager) {
        console.warn('[createTopic] No channelManager available, proceeding without waiting for event');
        resolve();
        return;
      }
      
      // Define listener with proper type
      let unsubscribe: { remove: () => void } | null = null;
      
      try {
        // Use type assertion for the OEvent listener to handle different return types
        const listenerResult = model.channelManager.onUpdated.listen(() => {
          console.log(`[createTopic] Channel update event received for ${generatedId}, topic is now ready`);
          if (unsubscribe && typeof unsubscribe.remove === 'function') {
            unsubscribe.remove();
          }
          resolve();
        });

        // Handle different types of listener results
        if (listenerResult && typeof listenerResult === 'object' && 'remove' in listenerResult) {
          unsubscribe = listenerResult as { remove: () => void };
        } else if (typeof listenerResult === 'function') {
          // Convert function to object with remove method
          unsubscribe = {
            remove: listenerResult as () => void
          };
        }
      } catch (error) {
        console.warn(`[createTopic] Error setting up channel listener: ${error}`);
        resolve(); // Continue even if listener setup fails
        return;
      }

      // Set a safety timeout in case the event doesn't fire
      setTimeout(() => {
        console.warn(`[createTopic] Channel event timeout for ${generatedId}, proceeding anyway`);
        if (unsubscribe && typeof unsubscribe.remove === 'function') {
          unsubscribe.remove();
        }
        resolve();
      }, 1000);
    });

    // Verify the topic channel exists after waiting
    try {
      console.log(`[createTopic] Verifying topic channel exists for ${generatedId}`);
      const verifyTopicRoom = await model.topicModel.enterTopicRoom(generatedId);
      if (!verifyTopicRoom) {
        throw new Error('Topic room verification failed');
      }
    } catch (error) {
      console.error(`[createTopic] Topic channel verification failed: ${error}`);
      // Continue anyway - the topic was created, but posting might fail
    }

    // If this is a "Chat with" topic for an LLM and no settings provided, try to get them
    let modelNameForSettings: string | null = null;
    if (!llmSettings && sanitizedName.startsWith('Chat with ') && generatedId.startsWith('chat-with-')) {
      try {
        modelNameForSettings = sanitizedName.substring('Chat with '.length);
        console.log(`[createTopic] Looking for LLM settings for model: ${modelNameForSettings}`);
        
        // Try to get the LLMManager using public methods only
        let llmManager = null;
        if (model.getModelManager && typeof model.getModelManager === 'function') {
          llmManager = model.getModelManager();
        }
        
        // If no LLM manager, try to find models directly
        let models: any[] = [];
        if (llmManager) {
          // Get models from manager
          try {
            if (typeof llmManager.cachedListModels === 'function') {
              models = await llmManager.cachedListModels() || [];
            } else if (typeof llmManager.listModels === 'function') {
              models = await llmManager.listModels() || [];
            }
          } catch (e) {
            console.warn(`[createTopic] Error getting models from LLMManager: ${e}`);
          }
        }
          
        const llmModel = Array.isArray(models) ? 
          models.find((m: any) => m && m.name === modelNameForSettings) : 
          null;
          
        if (llmModel && llmManager) {
          // Try to use the topic name directly to get settings
          // Most LLMSettings now have the topic name as their name property
          const topicBasedSettingsKey = sanitizedName;
          
          // Use findKnownModel which is a public method
          let settings = null;
          if (typeof llmManager.findKnownModel === 'function') {
            settings = llmManager.findKnownModel(topicBasedSettingsKey) || 
                       llmManager.findKnownModel(modelNameForSettings);
          }
          
          if (settings) {
            llmSettings = settings;
            console.log(`[createTopic] Found LLM settings for topic: ${sanitizedName}`);
          }
        }
      } catch (error) {
        console.warn(`[createTopic] Error getting LLM settings for topic: ${error}`);
        // Continue without settings if there was an error
      }
    }

    // Separate function to post settings, with its own error handling
    if (llmSettings) {
      await postLLMSettingsToTopic(model, generatedId, llmSettings, modelNameForSettings);
    }

    // Add journal entry for topic creation
    if (model.journalModel) {
      try {
        const entry = {
          $type$: 'JournalEntry',
          id: `topic-created-${generatedId}-${Date.now()}`,
          timestamp: Date.now(),
          type: 'topic_created',
          data: {
            topicId: generatedId,
            topicName: sanitizedName,
            event: 'created'
          }
        };
        model.journalModel.onUpdated.emit({
          type: 'topic_created',
          entry
        });
      } catch (error) {
        console.error('[createTopic] Failed to create journal entry:', error);
        // Don't throw - topic creation was successful
      }
    }

    console.log(`[createTopic] Successfully created topic: ${generatedId}`);
    return generatedId;
  } catch (error) {
    console.error(`[createTopic] Error creating topic ${generatedId}:`, error);
    throw error;
  }
}

/**
 * Post LLM settings to a topic as a formatted message
 * Separated to improve error handling and avoid failures affecting topic creation
 */
async function postLLMSettingsToTopic(model: any, topicId: string, llmSettings: any, modelName?: string | null): Promise<void> {
  try {
    console.log(`[postLLMSettingsToTopic] Attempting to post settings to topic ${topicId}`);
    
    // Re-enter the topic room to ensure we have a fresh connection
    const topicRoom = await model.topicModel.enterTopicRoom(topicId);
    if (!topicRoom) {
      throw new Error('Failed to enter topic room for posting settings');
    }
    
    // Get the LLM object from its ID hash
    let llmObj: any = null;
    
    try {
      if (llmSettings.llm) {
        const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
        llmObj = await getObjectByIdHash(llmSettings.llm);
      }
    } catch (error) {
      console.warn(`[postLLMSettingsToTopic] Error getting LLM from ID hash: ${error}`);
    }
    
    if (llmObj) {
      // Format the model settings for the welcome message
      const settingsMsg = `Topic created with model: ${llmObj.name || modelName || 'Unknown'}
Model version: ${llmObj.architecture || 'Unknown'} (${llmObj.quantization || 'Unknown'})
Context size: ${llmObj.contextLength || 'Default'} tokens
Parameters: 
- Temperature: ${llmObj.temperature || 'Default'}
- Max tokens: ${llmObj.maxTokens || 'Default'}
- Threads: ${llmObj.threads || 'Default'}
Settings ID: ${llmSettings.name}
Created: ${llmSettings.createdAt || new Date().toISOString()}
Modified: ${llmSettings.modified ? new Date(llmSettings.modified).toISOString() : new Date().toISOString()}
`;
      // Post the formatted message to the topic
      console.log(`[postLLMSettingsToTopic] Posting LLM settings message`);
      await topicRoom.sendMessage(settingsMsg);
    } else {
      // Fall back to basic message if we couldn't get the LLM object
      console.log(`[postLLMSettingsToTopic] Posting basic LLM settings message (no LLM object found)`);
      await topicRoom.sendMessage(`Topic created with model settings: ${llmSettings.name || modelName || 'Unknown'}`);
    }
    
    console.log(`[postLLMSettingsToTopic] Successfully posted settings to topic ${topicId}`);
  } catch (error) {
    console.error('[postLLMSettingsToTopic] Error posting LLM settings:', error);
    // Don't throw, just log the error - this is not critical
  }
}

// Remove redundant functions since we're handling everything in createTopic
const WELCOME_MESSAGE = 'Topic created';

/**
 * Fallback topic creation for when TopicModel.createGroupTopic isn't available
 * @deprecated Use createTopic instead
 */
function createTopicFallback(topicModel: any, topicName: string, topicId: string): Promise<string> {
  debug.error('ERROR: TopicModel.createGroupTopic function not available');
  console.error(`[createTopicFallback] ERROR: TopicModel.createGroupTopic function not available`);
  throw new Error('TopicModel.createGroupTopic is required to create a topic - fallback not supported');
}

/**
 * Get the latest Someone object for each Person ID
 * This ensures we use the most recent version of each Person
 * in the content-addressed storage model
 * 
 * @param contacts Array of Someone objects from leuteModel.others()
 * @returns Array keeping only the most recent Someone per Person
 */
export async function deduplicateByPersonId(contacts: any[]): Promise<any[]> {
  console.log(`[deduplicateByPersonId] Deduplicating ${contacts.length} Someone objects`);
  
  // Map to track which Someone to use for each Person ID (most recent one)
  const personIdToSomeone = new Map<string, {someone: any, timestamp: number}>();
  
  // Process each contact to find Person ID
  for (const contact of contacts) {
    try {
      // Get the Person ID for this contact
      let personId;
      
      if (typeof contact.mainIdentity === 'function') {
        personId = await contact.mainIdentity();
      } else {
        personId = contact.personId;
      }
      
      if (personId) {
        try {
          // Ensure personId is a valid SHA256IdHash
          const safePersonId = ensureIdHash(personId);
          const personIdStr = safePersonId.toString();
          const timestamp = contact.modified || contact.created || 0;
          
          // If this is a newer Someone for the same Person ID, use this one
          if (!personIdToSomeone.has(personIdStr) || 
              personIdToSomeone.get(personIdStr)!.timestamp < timestamp) {
            personIdToSomeone.set(personIdStr, {
              someone: contact,
              timestamp
            });
          }
        } catch (error) {
          console.error(`[deduplicateByPersonId] Invalid Person ID hash:`, error);
          // Skip this contact if the ID hash is invalid
        }
      }
    } catch (error) {
      console.error(`[deduplicateByPersonId] Error processing contact:`, error);
    }
  }
  
  // Extract the latest Someone objects
  const latest = Array.from(personIdToSomeone.values()).map(entry => entry.someone);
  
  console.log(`[deduplicateByPersonId] Original: ${contacts.length}, Deduplicated: ${latest.length}`);
  return latest;
}

/**
 * Options for getting a profile display name
 */
export interface GetProfileDisplayNameOptions {
  /** Fallback name to use if no name is found in the profile */
  fallbackName?: string;
  /** Whether to fall back to email if no name is found */
  fallbackToEmail?: boolean;
}

/**
 * Get the display name for a profile
 * 
 * NOTE: There's a mismatch between TypeScript definitions and runtime objects.
 * The ProfileModel definition doesn't match the actual structure of runtime Profile objects.
 * We use @ts-ignore to bypass TypeScript limitations while preserving runtime behavior.
 * 
 * @param profile The profile to get the display name for
 * @param options Options for getting the display name
 * @returns The display name for the profile
 */
export async function getProfileDisplayName(
  profile: any, 
  options: GetProfileDisplayNameOptions = {}
): Promise<string> {
  try {
    // Default options
    const opts = {
      fallbackName: 'Unnamed Contact',
      fallbackToEmail: true,
      ...options
    };
    
    // Check profile data.name first
    // @ts-ignore - Runtime profile has data property not in TypeScript definitions
    if (profile.data && profile.data.name) {
      return profile.data.name;
    }
    
    // Check profile.name
    // @ts-ignore - Runtime profile has name property not in TypeScript definitions
    if (profile.name) {
      return profile.name;
    }
    
    // Check personDescriptions for PersonName
    // @ts-ignore - Runtime profile structure differs from TypeScript definitions
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      for (const desc of profile.personDescriptions) {
        // If it's an object
        if (typeof desc === 'object' && desc.$type$ === 'PersonName' && desc.name) {
          return desc.name;
        }
        
        // If it's a hash reference, would need to load - skip for now
      }
    }
    
    // For AI profiles, check LLM data
    if (profile.data?.llm?.name) {
      return profile.data.llm.name;
    }
    
    // Fall back to email if enabled
    if (opts.fallbackToEmail) {
      // Check profile.data.email
      if (profile.data?.email) {
        return profile.data.email;
      }
      
      // Check personDescriptions for Email
      if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
        for (const desc of profile.personDescriptions) {
          if (typeof desc === 'object' && desc.$type$ === 'Email' && desc.email) {
            return desc.email;
          }
        }
      }
    }
    
    // Return fallback name if nothing else works
    return opts.fallbackName;
  } catch (error) {
    console.error('[getProfileDisplayName] Error getting display name:', error);
    return options.fallbackName || 'Unnamed Contact';
  }
}

export async function createTopicForLLM(modelNameOrLLM: string | LLM): Promise<any> {
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  const topicModel = ModelService.getTopicModel();
  if (!topicModel) {
    debug.warn('TopicModel not available');
    return undefined;
  }
  const topics = await topicModel.createGroupTopic(modelName);
  // Handle case where topics is an array
  const topic = Array.isArray(topics) ? topics[0] : topics;
  if (!topic || !topic.id) {
    return undefined;
  }
  return topicModel.enterTopicRoom(topic.id);
}

/**
 * Get an existing topic for an LLM
 */
export async function getTopicForLLM(modelNameOrLLM: string | LLM): Promise<any> {
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  
  // First ensure the LLM exists and is initialized
  const someone = await getOrCreateSomeoneForLLM(modelNameOrLLM);
  if (!someone) {
    debug.warn('Failed to get or create Someone for LLM');
    return undefined;
  }

  // Then try to get existing topic
  const existingTopic = await getTopicForLLM(modelNameOrLLM);
  if (existingTopic) {
    return existingTopic;
  }

  // Now create the topic since we know the LLM exists
  const topicId = await createTopic(`Chat with ${modelName}`, `chat-with-${modelName.toLowerCase()}`);
  
  const topicModel = ModelService.getTopicModel();
  if (!topicModel) {
    throw new Error('TopicModel not available');
  }

  return topicModel.enterTopicRoom(topicId);
}

/**
 * Get or create a topic for an LLM
 */
export async function getOrCreateTopicForLLM(
  model: AppModel,
  llmName: string
): Promise<any> {
  const { topicModel } = model;

  // Get the instance owner - this should be consistent with the LLM channel owner
  const instanceOwner = await getInstanceOwnerIdHash();

  // Create a deterministic topic ID based on the model name
  const modelName = llmName;
  const slugifiedName = modelName
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  const topicId = `chat-with-${slugifiedName}`;

  // Try to find existing topic first
  const existingTopic = await topicModel.topics.queryById(topicId);
  if (existingTopic) {
    return topicModel.enterTopicRoom(existingTopic.id);
  }

  // Create new topic with the instance owner
  const topics = await topicModel.createGroupTopic(modelName, topicId, instanceOwner);
  if (!topics || !Array.isArray(topics)) {
    return undefined;
  }

  const topic = topics[0];
  if (!topic || !topic.id) {
    return undefined;
  }

  // Enter the topic room
  const topicRoom = await topicModel.enterTopicRoom(topic.id);
  if (!topicRoom) {
    return undefined;
  }

  // Initialize channel with first message
  await topicRoom.sendMessage("Topic created");

  return topicRoom;
}

export async function getSomeoneForLLM(modelNameOrLLM: string | LLM): Promise<Someone | undefined> {
  const personId = await getPersonIdForLLM(modelNameOrLLM);
  if (!personId) {
    return undefined;
  }
  const leuteModel = ModelService.getLeuteModel();
  if (!leuteModel) {
    debug.warn('LeuteModel not available');
    return undefined;
  }
  const someone = await leuteModel.getSomeone(personId);
  return someone as Someone | undefined;
}

export async function createPersonForLLM(modelNameOrLLM: string | LLM): Promise<Person | undefined> {
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  const email = normalizeModelNameToEmail(modelName);
  
  const person: Person = {
    $type$: 'Person',
    email,
    name: modelName
  };

  const personId = await calculateIdHashOfObj(person) as SHA256IdHash<Person>;
  await storeVersionedObject(personId, person as any);
  return person;
}

export async function getOrCreatePersonForLLM(modelNameOrLLM: string | LLM): Promise<PersonWithEmail | undefined> {
  const personId = await getPersonIdForLLM(modelNameOrLLM);
  if (!personId) {
    return undefined;
  }

  // Try to get existing person
  const existingPerson = await getObjectByIdHash<Person>(personId);
  if (existingPerson && isValidPerson(existingPerson)) {
    return existingPerson as PersonWithEmail;
  }

  // Create new person if not found
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  if (!modelName) {
    return undefined;
  }

  const person = createPersonObject(modelName);
  await storeVersionedObject(personId, person as any);
  return person;
}

export async function createSomeoneForLLM(modelNameOrLLM: string | LLM): Promise<SomeoneInterface | undefined> {
  try {
    const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
    if (!modelName) {
      debug.warn('Model name is required');
      return undefined;
    }

    // Create and validate person
    const person = createPersonObject(modelName);
    const personId = await createPersonIdHash(person);
    if (!personId) {
      debug.warn('Failed to create valid person ID');
      return undefined;
    }

    // Store the person object
    await storeVersionedObject(personId, person as any);

    // Create profile with all required parameters
    const profile = await ProfileModel.constructWithNewProfile(
      personId,
      personId,
      'default',
      [],
      [{ $type$: 'PersonName', name: person.name }]
    );

    if (!profile?.idHash || !isValidSHA256IdHash<Profile>(profile.idHash)) {
      debug.warn('Failed to create valid profile for LLM');
      return undefined;
    }

    const profileIdHash = profile.idHash;

    // Create Someone with required parameters
    const someone = await SomeoneModel.constructWithNewSomeone(
      personId,
      profileIdHash
    );

    if (!someone?.idHash || !isValidSHA256IdHash<Someone>(someone.idHash)) {
      debug.warn('Failed to create valid Someone for LLM');
      return undefined;
    }

    const someoneIdHash = someone.idHash;

    // Create a Set for profile IDs
    const profileIds = new Set<SHA256IdHash<Profile>>();
    profileIds.add(profileIdHash);

    // Create the identities map
    const identities = new Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>();
    identities.set(personId, profileIds);

    // Create a properly typed Someone interface
    const someoneInterface: SomeoneInterface = {
      $type$: 'Someone',
      someoneId: someoneIdHash,
      idHash: someoneIdHash,
      personId,
      mainProfile: profileIdHash,
      identities
    };

    return someoneInterface;
  } catch (error) {
    debug.warn('Error creating Someone for LLM:', error);
    return undefined;
  }
}

export async function getOrCreateSomeoneForLLM(modelNameOrLLM: string | LLM): Promise<SomeoneInterface | undefined> {
  const someone = await getSomeoneForLLM(modelNameOrLLM);
  if (someone) {
    // Access Someone properties safely with type assertion
    const someoneAny = someone as any;
    return {
      $type$: 'Someone',
      someoneId: someoneAny.someoneId || someoneAny.idHash,
      idHash: someoneAny.someoneId || someoneAny.idHash,
      personId: someoneAny.personId || someoneAny.mainIdentity,
      mainProfile: someoneAny.mainProfile,
      identities: someoneAny.identities || new Map()
    } as SomeoneInterface;
  }
  return createSomeoneForLLM(modelNameOrLLM);
}

export async function addLLMToContacts(modelNameOrLLM: string | LLM): Promise<boolean> {
  const someone = await getOrCreateSomeoneForLLM(modelNameOrLLM);
  if (!someone?.someoneId || !isValidSHA256IdHash<Someone>(someone.someoneId)) {
    debug.warn('Failed to get or create valid Someone for LLM');
    return false;
  }

  const leuteModel = ModelService.getLeuteModel();
  if (!leuteModel) {
    debug.warn('LeuteModel not available');
    return false;
  }

  // Add to contacts with validated ID
  await leuteModel.addSomeoneElse(someone.someoneId);
  
  // Verify the contact was added by checking others list
  const others = await leuteModel.others();
  return Array.isArray(others) && others.some(contact => 
    contact && isValidSHA256IdHash<Someone>(contact.idHash) && contact.idHash === someone.someoneId
  );
}