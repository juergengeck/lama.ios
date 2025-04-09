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
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { LLMManager } from '../models/ai/LLMManager';
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

// Temporarily remove problematic imports that cause circular references or path issues
// In a production environment, these should be properly defined using the right paths

// Define minimal interfaces for the models we're working with
interface IChannelManager {
  createChannel(channelId: string, owner?: any): Promise<any>;
  onUpdated: OEvent<(
    channelInfoIdHash: string,
    channelId: string,
    channelOwner: string | null,
    timeOfEarliestChange: Date,
    changedElements: Array<any>
  ) => void>;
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
  // Convert to lowercase
  // Replace ALL non-alphanumeric characters (including periods, underscores, etc.) with hyphens
  // Replace multiple consecutive hyphens with a single hyphen
  // Remove leading/trailing hyphens
  return modelName.toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Normalize a model name to an email address format
 * This ensures consistent email generation for model names
 * 
 * @param modelName The model name to normalize
 * @returns Normalized email address
 */
export function normalizeModelNameToEmail(modelName: string): string {
  return `${slugifyModelName(modelName)}@llama.local`;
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

/**
 * Get the deterministic Person ID for an LLM model
 * Uses the canonical object ID hash identification system from ONE
 * 
 * @param modelNameOrLLM A string model name or LLM object
 * @returns The SHA256 ID hash for the Person, or undefined if it couldn't be calculated
 */
export async function getPersonIdForLLM(modelNameOrLLM: string | LLM): Promise<SHA256IdHash<Person> | undefined> {
  try {
    // Extract model name from parameter
    const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
    if (!modelName) {
      console.error('[getPersonIdForLLM] Model name is required');
      return undefined;
    }

    // Create a deterministic Person object with minimal required fields
    // This ensures consistent ID generation across all code paths
    const email = normalizeModelNameToEmail(modelName);
    const personObj: PersonWithEmail = {
      $type$: 'Person',
      email,
      name: modelName
    };
    
    // Use calculateIdHashOfObj which implements ONE's content-addressing approach
    // This will generate a consistent ID hash based on the object's content
    const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
    
    if (!personId || !isValidSHA256IdHash<Person>(personId)) {
      console.error(`[getPersonIdForLLM] Failed to calculate valid ID hash for model ${modelName}`);
      return undefined;
    }
    
    return personId;
  } catch (error) {
    console.error(`[getPersonIdForLLM] Error calculating Person ID:`, error);
    return undefined;
  }
}

/**
 * Core function for creating contacts with proper ordering
 * This is the SINGLE implementation that all contact creation flows must use
 * 
 * Flow:
 * 1. Check if Person exists by ID, create if not
 * 2. Check if Someone exists for Person ID
 * 3. Create Profile if needed
 * 4. Create Someone if needed
 * 5. Add Someone to contacts if not already present
 * 6. Return contact information
 * 
 * @param personData Object with Person data ($type$: 'Person' and additional properties)
 * @param leuteModel LeuteModel instance
 * @param profileOptions Options for profile creation
 * @returns Promise with contact information
 */
export async function createContactCore(
  personData: { $type$: 'Person'; [key: string]: any },
  leuteModel: any,
  profileOptions: {
    displayName?: string;
    descriptors?: PersonDescriptionTypes[];
    isAI?: boolean;
    llmData?: {
      name?: string;
      provider?: string;
      type?: string;
    };
  } = {}
): Promise<CreateContactResult> {
  if (!personData.$type$ || personData.$type$ !== 'Person') {
    throw new Error('Invalid person data: $type$ must be "Person"');
  }
  
  if (!leuteModel) {
    throw new Error('LeuteModel is required for contact creation');
  }
  
  console.log(`[createContactCore] Creating contact for Person data:`, JSON.stringify(personData));
  
  // STEP 1: Calculate Person ID and check if Person exists
  const personId = await calculateIdHashOfObj(personData) as SHA256IdHash<Person>;
  console.log(`[createContactCore] Calculated personId: ${personId}`);
  
  let personExists = false;
  try {
    const storedPerson = await getObjectByIdHash(personId);
    personExists = !!storedPerson;
  } catch (error) {
    personExists = false;
  }
  
  if (!personExists) {
    console.log(`[createContactCore] Person doesn't exist, creating`);
    await storeVersionedObject(personData);
  } else {
    console.log(`[createContactCore] Person already exists`);
  }
  
  // STEP 2: Check if Someone already exists for this Person
  let existingSomeone: any;
  try {
    existingSomeone = await leuteModel.getSomeone(personId);
  if (existingSomeone) {
      console.log(`[createContactCore] Found existing Someone with ID ${existingSomeone.idHash}`);
      
      // Ensure Someone is in contacts
      const others = await leuteModel.others();
      const alreadyInContacts = others.some((contact: any) => contact.idHash === existingSomeone.idHash);
      if (!alreadyInContacts) {
        console.log(`[createContactCore] Adding existing Someone ${existingSomeone.idHash} to contacts`);
        await leuteModel.addSomeoneElse(existingSomeone.idHash);
      }
      
      // Get the profile
    const profile = await existingSomeone.mainProfile();
      
      // Return existing contact info
    return {
      personId,
      someoneId: existingSomeone.idHash,
      profileId: profile.idHash,
      profile
    };
    }
  } catch (error) {
    // Someone not found, continue with creation
    console.log(`[createContactCore] No existing Someone found, will create`);
  }
  
  // STEP 3: Create descriptors for profile
  const descriptors: PersonDescriptionTypes[] = profileOptions.descriptors || [];
  
  // Add name descriptor if not already present
  if (!descriptors.some(d => d.$type$ === 'PersonName') && profileOptions.displayName) {
  descriptors.push({
    $type$: 'PersonName',
      name: profileOptions.displayName
  });
  }
  
  // Add organization descriptor for AI contacts
  if (profileOptions.isAI && !descriptors.some(d => d.$type$ === 'OrganisationName')) {
    descriptors.push({
      $type$: 'OrganisationName',
      name: 'AI Model'
    });
  }
  
  // STEP 4: Create Profile
  console.log(`[createContactCore] Creating profile with ${descriptors.length} descriptors`);
  const profile = await ProfileModel.constructWithNewProfile(
    personId,
    personId,
    'default',
    [], // Empty communication endpoints
    descriptors
  );
  
  if (!profile) {
    throw new Error(`Failed to create profile for personId ${personId}`);
  }
  
  // Store AI-specific data if needed
  if (profileOptions.isAI && profileOptions.llmData) {
    await profile.loadLatestVersion();
    profile.personDescriptions = profile.personDescriptions || [];
    
    // Add AI data as a PersonStatus description
    const aiStatus: PersonStatus = {
      $type$: 'PersonStatus',
      value: JSON.stringify({
        isAI: true,
        modelName: profileOptions.llmData.name || '',
        provider: profileOptions.llmData.provider || '',
        type: profileOptions.llmData.type || ''
      }),
      timestamp: Date.now(),
      location: 'ai-metadata'
    };
    
    profile.personDescriptions.push(aiStatus);
  }
  
  await profile.saveAndLoad();
  
  // STEP 5: Create Someone
  console.log(`[createContactCore] Creating Someone with profile ${profile.idHash}`);
  const someone = await SomeoneModel.constructWithNewSomeone(
    personId,
    profile.idHash
  );
  
  if (!someone) {
    throw new Error(`Failed to create Someone for personId ${personId}`);
  }
  
  await someone.saveAndLoad();
  
  // STEP 6: Add Someone to contacts
  console.log(`[createContactCore] Adding Someone ${someone.idHash} to contacts`);
  await leuteModel.addSomeoneElse(someone.idHash);
  
  // STEP 7: Verify Someone retrieval by Person ID
  const retrievedSomeone = await leuteModel.getSomeone(personId);
  if (!retrievedSomeone) {
    throw new Error(`Data integrity error: Someone created but cannot be retrieved using Person ID ${personId}`);
  }
  
  return {
    personId,
    someoneId: someone.idHash,
    profileId: profile.idHash,
    profile
  };
}

/**
 * Create a contact with proper Person, Profile, and Someone objects
 * Now uses the unified createContactCore function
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
  console.log(`[createContact] Input email or name: "${email}"`);
  const normalizedEmail = normalizeEmailOrModelName(email);
  console.log(`[createContact] Normalized email: "${normalizedEmail}"`);
  
  // Create Person data
  const personData = { 
    $type$: 'Person' as const, 
    email: normalizedEmail 
  };
  
  // Use core function for creation
  return createContactCore(
    personData,
    leuteModel,
    {
      displayName: options.displayName || normalizedEmail.split('@')[0],
      isAI: options.isAI,
      llmData: options.llmData
    }
  );
}

/**
 * Retrieves or creates a Someone object representing the LLM.
 * Ensures the Person and Profile exist first.
 * @param llmName The name of the LLM model
 * @param appModel The initialized AppModel instance or an object with leuteModel and llmManager
 * @returns Promise resolving to the Someone object
 */
export async function getOrCreateSomeoneForLLM(
  llmName: string,
  appModel: any
): Promise<any> {
  console.log(`[getOrCreateSomeoneForLLM] Processing LLM ${llmName}`);
  
  // Fail fast if dependencies aren't available
  if (!appModel) {
    throw new Error("[getOrCreateSomeoneForLLM] AppModel or equivalent object is required");
  }
  
  // Handle both standard AppModel and custom {leuteModel, llmManager} object format
  const leuteModel = appModel.leuteModel;
  const llmManager = appModel.llmManager;
  
  if (!leuteModel) {
    throw new Error("[getOrCreateSomeoneForLLM] LeuteModel not available in the provided object");
  }
  
  if (!llmManager) {
    throw new Error("[getOrCreateSomeoneForLLM] LLMManager not available in the provided object");
  }
  
  // Get the model
  const llm = await llmManager.getModelByName(llmName);
  if (!llm) {
    throw new Error(`[getOrCreateSomeoneForLLM] Model not found: ${llmName}`);
  }
  
  // Calculate ID hash directly
  const idHash = await calculateIdHashOfObj(llm);
  
  // Create deterministic Person ID directly using the canonical method
  const personObject = {
    $type$: 'Person' as const,
    email: normalizeModelNameToEmail(llmName) // Use the canonical email
  };
  const representativePersonId = await calculateIdHashOfObj(personObject) as SHA256IdHash<Person>; // Calculate inline
  
  // Validate the calculated Person ID
  if (!representativePersonId || !isValidSHA256IdHash<Person>(representativePersonId)) {
    throw new Error(`[getOrCreateSomeoneForLLM] Failed to calculate a valid Person ID hash for ${llmName}`);
  }
  
  // Construct minimal AppModel if needed
  const modelForPersona = {
    leuteModel,
    llmManager,
    profileModel: appModel.profileModel,
    someoneModel: appModel.someoneModel
  };
  
  // Ensure the persona exists and get the SomeoneModel back directly
  const someone = await ensureLLMPersonaExists(representativePersonId, llm, modelForPersona, llmManager);
  
  // Check if ensureLLMPersonaExists returned a valid Someone object
  if (!someone) {
    // This case should ideally not happen if ensureLLMPersonaExists throws on failure,
    // but adding a check for robustness.
    throw new Error(`[getOrCreateSomeoneForLLM] Failed to get or create Someone object for ${representativePersonId} after ensuring persona exists`);
  }
  
  // Return the directly obtained Someone object
  return someone;
}

/**
 * Creates a contact (Someone) for a given LLM.
 * This function expects the initialized AppModel and LLMManager.
 * @param llmName The name of the LLM model
 * @param appModel The initialized AppModel instance
 * @param llmManager The LLMManager instance
 * @returns Promise resolving to the Someone ID hash or null if creation fails
 */
export async function createContactForLLM(
  llmName: string,
  appModel: any, // Use 'any' for flexibility, but validate contents
  llmManager: any // Use 'any' for flexibility, but validate contents
): Promise<string | null> {
  console.log(`[createContactForLLM] Attempting to create contact for ${llmName}`);
  
  // CRITICAL: Validate parameters
  if (!appModel) {
    console.error("[createContactForLLM] Error: appModel is undefined");
    throw new Error("AppModel instance is required but was undefined");
  }
  
  if (!llmManager) {
    console.error("[createContactForLLM] Error: llmManager is undefined");
    throw new Error("LLMManager instance is required but was undefined");
  }
  
  const leuteModel = appModel.leuteModel;
  if (!leuteModel) {
    console.error("[createContactForLLM] LeuteModel not available in the provided AppModel");
    return null;
  }

  try {
    // Create or retrieve the Someone object representing the LLM
    const someone = await getOrCreateSomeoneForLLM(llmName, appModel);

    if (!someone) {
      throw new Error(`Failed to get or create Someone for ${llmName}`);
    }

    // Add the new contact (Someone) to the user's contact list
    await leuteModel.addSomeoneElse(someone.idHash);
    console.log(`[createContactForLLM] Added Someone ${someone.idHash} for ${llmName} to contacts`);

    // Create or get the settings topic associated with this LLM
    const llmObject = await llmManager.getModelByName(llmName);
    if (!llmObject || !llmObject.idHash) {
      throw new Error(`Could not retrieve LLM object or ID hash for ${llmName} in createContactForLLM`);
    }
    
    // Pass appModel and llmManager to getOrCreateTopicForLLM
    await getOrCreateTopicForLLM(llmObject, appModel, llmManager);

    console.log(`[createContactForLLM] Contact creation and topic association complete for ${llmName}`);
    return someone.idHash;

  } catch (error) {
    console.error(`[createContactForLLM] Error creating contact for ${llmName}:`, error);
    return null;
  }
}

/**
 * Creates a topic for a given LLM - Assumes Someone already exists.
 * 
 * @param llm The LLM object
 * @param llmIdHash The hash ID of the LLM object
 * @param modelContainer Object containing leuteModel instance
 * @param llmManager The LLMManager instance (potentially unused now, review later)
 * @param someoneIdHash The ID hash of the *existing* Someone object for the LLM
 * @returns Promise resolving to the topic ID if created successfully
 */
export async function createTopic(
  llm: any,
  llmIdHash: string, // Keep for potential future use or logging
  modelContainer: { topicModel: TopicModelWithCreateGroupTopic, channelManager: IChannelManager }, // Require TopicModel and ChannelManager
  llmManager: any, // Keep for now, might remove later
  someoneIdHash: SHA256IdHash<Someone> // Add required Someone ID hash
): Promise<string> { // Return string, throw on error
  console.log(`[createTopic] Creating topic for model ${llm.name} with participant ${someoneIdHash}`);

  // Ensure required models are present
  if (!modelContainer.topicModel) {
    throw new Error('[createTopic] TopicModel is missing in modelContainer');
  }
  if (!modelContainer.channelManager) {
    throw new Error('[createTopic] ChannelManager is missing in modelContainer');
  }

  // Use the deterministic topic ID based on model name
  const topicId = createDeterministicTopicId(llm.name);
  console.log(`[createTopic] Using topic ID: ${topicId}`);

  try {
    // Check if the topic already exists using TopicModel
    const existingTopic = await modelContainer.topicModel.topics.queryById(topicId);
    if (existingTopic) {
      console.log(`[createTopic] Topic ${topicId} already exists.`);
      return topicId;
    }

    // Get the instance owner ID hash for channel creation
    const instanceOwner = await getInstanceOwnerIdHash();
    if (!instanceOwner) {
      throw new Error('[createTopic] Instance owner ID hash is not available');
    }

    // Create the topic using TopicModel - this internally performs registry verification
    console.log(`[createTopic] Creating topic with ID ${topicId} and channel owner ${instanceOwner}`);
    const topic = await modelContainer.topicModel.createGroupTopic(
      `Chat with ${llm.name}`, // Use a descriptive name
      topicId,                 // Use the deterministic topic ID
      instanceOwner as any     // Provide the channel owner
    );

    if (!topic || !topic.id) {
      throw new Error(`[createTopic] Failed to create topic object for ${topicId}`);
    }

    console.log(`[createTopic] Topic ${topicId} created successfully.`);

    // Enter the topic room to initialize it (send initial message)
    const topicRoom = await modelContainer.topicModel.enterTopicRoom(topic.id);
    await topicRoom.sendMessage(`AI Topic Initialized: ${llm.name}`);
    console.log(`[createTopic] Sent initial message to topic ${topic.id}`);

    // Return the topic ID directly - TopicModel's internal verification is sufficient
    return topic.id;
  } catch (error) {
    console.error(`[createTopic] Error creating or initializing topic ${topicId}:`, error);
    throw new Error(`Failed to create/initialize topic ${topicId}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Creates a deterministic topic ID for a model name
 * 
 * @param modelName Name of the model to create a topic ID for
 * @returns A deterministic topic ID
 */
function createDeterministicTopicId(modelName: string): string {
  // Use the same slugification logic as elsewhere in the codebase
  const slugifiedName = slugifyModelName(modelName);
  return `chat-with-${slugifiedName}`;
}

/**
 * Get a topic for an LLM, creating one if it doesn't exist
 * Uses deterministic ID generation to ensure consistency
 */
export async function getTopicForLLM(modelNameOrLLM: string | LLM, appModel: AppModel, llmManager: LLMManager): Promise<any> {
  const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
  if (!modelName) {
    debug.warn('Model name required for getTopicForLLM');
    return undefined;
  }
  
  console.log(`[getTopicForLLM] Finding or creating topic for ${modelName}`);
  
  // Get the topic model
  const topicModel = ModelService.getTopicModel();
  if (!topicModel) {
    console.error('[getTopicForLLM] TopicModel not available');
    return undefined;
  }

  // First ensure the Someone for the LLM exists
  const someone = await getOrCreateSomeoneForLLM(modelNameOrLLM, appModel);
  if (!someone || !someone.idHash) { // Ensure we have a valid someone and their ID hash
    console.error('[getTopicForLLM] Failed to get or create Someone for LLM, cannot proceed');
    throw new Error(`[getTopicForLLM] Could not get or create Someone for ${modelName}`);
  }
  const someoneIdHash = someone.idHash as SHA256IdHash<Someone>;

  // Generate a deterministic topic ID using the canonical slugification method
  const slugifiedModelName = slugifyModelName(modelName);
  const topicId = `chat-with-${slugifiedModelName}`;

  // First try to find an existing topic by ID
  try {
    console.log(`[getTopicForLLM] Looking for existing topic with ID: ${topicId}`);
    const existingTopic = await topicModel.topics.queryById(topicId);
    if (existingTopic) {
      console.log(`[getTopicForLLM] Found existing topic with ID: ${topicId}`);
      
      // Try to enter the topic room
      try {
        const topicRoom = await topicModel.enterTopicRoom(topicId);
        if (topicRoom) {
          console.log(`[getTopicForLLM] Successfully entered existing topic room: ${topicId}`);
          return topicRoom;
        } else {
          console.warn(`[getTopicForLLM] Found topic ${topicId} but couldn't enter room`);
          // Continue to topic creation as a fallback
        }
      } catch (error) {
        console.warn(`[getTopicForLLM] Error entering existing topic room: ${error}`);
        // Continue to topic creation as a fallback
      }
    }
  } catch (error) {
    console.warn(`[getTopicForLLM] Error checking for existing topic: ${error}`);
    // Continue to topic creation
  }

  // No existing topic found or couldn't enter room, create a new one
  console.log(`[getTopicForLLM] Creating new topic for ${modelName} with ID ${topicId}`);
  
  try {
    // Create the topic with a deterministic ID
    const displayName = `Chat with ${modelName}`;
    const modelObj = typeof modelNameOrLLM === 'string' ? undefined : modelNameOrLLM;
    if (!llmManager) throw new Error('LLMManager needed to calculate hash');
    const modelForHash = modelObj ?? (await llmManager.findKnownModel(modelName));
    if (!modelForHash) throw new Error (`Could not find model ${modelName} to calculate hash`);
    
    // Calculate hash directly
    const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
    const idHash = await calculateIdHashOfObj(modelForHash);
    
    // Create a basic LLM object if we only have a string name
    const llmObject = modelObj ?? {
      $type$: 'LLM',
      name: modelName,
      displayName: modelName,
      created: new Date(),
      modified: new Date(),
      createdAt: new Date().toISOString(),
      lastUsed: new Date().toISOString()
    };
    
    // Pass all required args to createTopic, including the Someone ID hash
    const newTopicId = await createTopic(llmObject, idHash, appModel, llmManager, someoneIdHash);
    
    console.log(`[getTopicForLLM] Created new topic with ID: ${newTopicId}`);
    
    // Get the topic room without additional validation
    const topicRoom = await topicModel.enterTopicRoom(newTopicId);
    return topicRoom;
  } catch (error) {
    console.error(`[getTopicForLLM] Error creating topic for ${modelName}:`, error);
    throw error; // Re-throw error
  }
}

/**
 * Create or get a topic for an LLM model
 * Helper function to create a topic for an LLM
 * 
 * @param topicModel TopicModel instance
 * @param leuteModel LeuteModel instance
 * @param someone Someone object for the LLM
 * @param modelName Name of the LLM model
 * @param topicName Optional custom topic name
 * @returns Promise resolving to the topic ID
 */
export async function getOrCreateTopicForLLM(
  modelNameOrLLM: LLM, // Expect LLM object now for consistency
  appModel: AppModel,
  llmManager: LLMManager // Add llmManager parameter
): Promise<string> {
  const modelName = modelNameOrLLM.name;
  
  // Get idHash either directly or calculate it
  let idHash = modelNameOrLLM.idHash;
  if (!idHash && llmManager) {
    try {
      // First try to get it from the manager
      idHash = await llmManager.getModelIdHash(modelName);
      
      // If that fails, calculate it
      if (!idHash) {
        const result = await llmManager.calculateHashes(modelNameOrLLM);
        idHash = result.idHash;
      }
    } catch (err) {
      console.error(`[getOrCreateTopicForLLM] Error getting model ID hash:`, err);
    }
  }
  
  const topicId = createDeterministicTopicId(modelName); // Pass modelName
  const topicModel = appModel.topicModel as TopicModelWithCreateGroupTopic;

  console.log(`[getOrCreateTopicForLLM] Processing topic for model ${modelName} with ID hash ${idHash || 'unknown'}`);

  if (!topicModel || !llmManager) {
    throw new Error('[getOrCreateTopicForLLM] Missing required models or LLMManager');
  }

  if (!idHash) {
    console.warn('[getOrCreateTopicForLLM] No model ID hash available, will try to continue anyway');
  }

  // Get the Someone object first
  const someone = await getOrCreateSomeoneForLLM(modelNameOrLLM, appModel);
  if (!someone || !someone.idHash) {
    throw new Error(`[getOrCreateTopicForLLM] Failed to get or create Someone for ${modelName}`);
  }
  const someoneIdHash = someone.idHash as SHA256IdHash<Someone>;
  console.log(`[getOrCreateTopicForLLM] Using Someone with ID ${someoneIdHash} for model ${modelName}`);

  try {
    // First check if the topic already exists
    let existingTopic;
    if (topicModel.topics && topicModel.topics.queryById) {
      try {
        existingTopic = await topicModel.topics.queryById(topicId);
      } catch (err) {
        console.warn(`[getOrCreateTopicForLLM] Error checking for existing topic:`, err);
      }
    }

    if (existingTopic) {
      console.log(`[getOrCreateTopicForLLM] Topic ${topicId} already exists for model ${modelName}`);
      return topicId;
    }

    // Topic does not exist, create it
    console.log(`[getOrCreateTopicForLLM] Creating topic for ${modelName}`);

    // Pass all required args to createTopic, including the someoneIdHash
    const newTopicId = await createTopic(
      modelNameOrLLM, 
      idHash || `topic-${modelName}-generated`, // Fallback if idHash is undefined
      appModel, 
      llmManager, 
      someoneIdHash
    );

    // We trust that if createTopic didn't throw an exception, it succeeded
    console.log(`[getOrCreateTopicForLLM] Topic created successfully for ${modelName}: ${newTopicId}`);
    return newTopicId;

  } catch (error) {
    console.error(`[getOrCreateTopicForLLM] Failed to create topic for ${modelName}:`, error);
    throw error; // Re-throw error
  }
}

/**
 * Get a Someone for an LLM model (without creating if not found)
 * Use getOrCreateSomeoneForLLM for creating if not found
 * 
 * @param modelNameOrLLM Model name or LLM object
 * @returns Promise with Someone object or undefined if not found
 */
export async function getSomeoneForLLM(modelNameOrLLM: string | LLM): Promise<any | undefined> {
  try {
    const modelName = typeof modelNameOrLLM === 'string' ? modelNameOrLLM : modelNameOrLLM.name;
    if (!modelName) {
      console.error('[getSomeoneForLLM] Model name is required');
    return undefined;
  }

    console.log(`[getSomeoneForLLM] Looking up Someone for ${modelName}`);
    
    // Get the leuteModel
  const leuteModel = ModelService.getLeuteModel();
  if (!leuteModel) {
      console.error('[getSomeoneForLLM] LeuteModel not available');
    return undefined;
}

    // Calculate the Person ID deterministically
  const email = normalizeModelNameToEmail(modelName);
    const personObj = {
      $type$: 'Person' as const,
    email,
    name: modelName
  };

    const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
    
    // Look up Someone by Person ID
    try {
      const someone = await leuteModel.getSomeone(personId);
      if (someone) {
        console.log(`[getSomeoneForLLM] Found Someone for ${modelName} with ID ${someone.idHash}`);
        return someone;
      }
  } catch (error) {
      // Someone not found
      console.log(`[getSomeoneForLLM] No Someone found for ${modelName}`);
    return undefined;
    }
    
    return undefined;
  } catch (error) {
    console.error(`[getSomeoneForLLM] Error:`, error);
    return undefined;
  }
}

// Add registry debugging function at the top of the file
/**
 * Logs information about the global Someone registry
 * This helps track duplicate Someone objects and registry state
 * @param registry Optional registry to use instead of the global one
 */
function logRegistryState(registry?: Map<string, string>) {
  // Use provided registry or global one
  const registryToUse = registry || (window as any).__someoneRegistry;
  
  if (!registryToUse) {
    console.log(`[Registry Debug] Registry not initialized yet`);
    return;
  }
  
  console.log(`[Registry Debug] Registry has ${registryToUse.size} entries`);
  
  // Log first 5 entries to avoid too much output
  let count = 0;
  for (const [personId, someoneId] of registryToUse.entries()) {
    if (count >= 5) {
      console.log(`[Registry Debug] ... and ${registryToUse.size - 5} more entries`);
      break;
    }
    console.log(`[Registry Debug] - Person ID: ${personId.substring(0, 8)}... -> Someone ID: ${someoneId.substring(0, 8)}...`);
    count++;
  }
}

// Add this function to check for duplicate Someones by Person ID
/**
 * Checks for duplicate Someone objects that reference the same Person ID
 * @param leuteModel The LeuteModel instance to check
 * @param personId The Person ID to check
 * @returns Promise resolving to an array of duplicate Someone objects if found
 */
async function checkForDuplicateSomeones(leuteModel: LeuteModel, personId: SHA256IdHash<Person>): Promise<any[]> {
  try {
    // Get all contacts
    const others = await leuteModel.others();
    if (!Array.isArray(others) || others.length === 0) {
      return [];
    }
    
    // Find all Someone objects with this Person ID
    const matchingSomeones: any[] = [];
    
    for (const other of others) {
      try {
        if (!other) continue;
        
        // Use mainIdentity to get the Person ID
        if (typeof other.mainIdentity === 'function') {
          try {
            const otherPersonId = await other.mainIdentity();
            if (otherPersonId && otherPersonId === personId) {
              matchingSomeones.push(other);
            }
          } catch (error) {
            // Skip this Someone if error getting mainIdentity
          }
        }
      } catch (e) {
        // Skip this Someone if error
      }
    }
    
    // If there are duplicates, log warning
    if (matchingSomeones.length > 1) {
      const ids = matchingSomeones.map(s => s.idHash).sort().join(", ");
      console.warn(`[DUPLICATE SOMEONES] Found ${matchingSomeones.length} Someones for Person ID ${personId}`);
      console.warn(`[DUPLICATE SOMEONES] Someone IDs: ${ids}`);
    }
    
    return matchingSomeones;
  } catch (error) {
    console.error(`[checkForDuplicateSomeones] Error:`, error);
    return [];
  }
}

/**
 * IMPORTANT: SHA256IdHash objects in ONE are opaque types 
 * that should be used directly with the ensureIdHash function.
 * 
 * - Do NOT use string methods like toLowerCase() or trim() on hash objects
 * - Direct '===' comparisons work correctly on hash objects 
 * - Use ensureIdHash() to ensure consistent hash type handling
 * - SHA256IdHash objects represent IDs in ONE's content-addressing system
 * 
 * When using registry maps for caching:
 * - Use toString() only when storing in Maps that require string keys
 * - Do not modify the string representation with toLowerCase()/trim()
 * - When retrieving, use ensureIdHash() to convert back to proper SHA256IdHash
 */

/**
 * Ensures that the Person, Profile, and Someone objects exist for an LLM's representative identity.
 * Creates them if they don't exist.
 */
async function ensureLLMPersonaExists(
  personId: SHA256IdHash<Person>,
  model: LLM,
  modelContainer: any, // Accept any object with the required models
  llmManager: LLMManager
): Promise<any> {
    const leuteModel = modelContainer.leuteModel;
    const profileModel = modelContainer.profileModel;

    if (!leuteModel) {
        throw new Error("[ensureLLMPersonaExists] LeuteModel not available");
    }

    try {
        // 1. Check/Create Person
        let personExists = false;
        try {
            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            const storedPerson = await getObjectByIdHash(personId);
            personExists = !!storedPerson;
            console.log(`[ensureLLMPersonaExists] Person existence check: ${personExists}`);
        } catch (error) {
            console.log(`[ensureLLMPersonaExists] Error checking Person existence: ${error}`);
            personExists = false;
        }
        
        if (!personExists) {
            console.log(`[ensureLLMPersonaExists] Person ${personId} not found, creating...`);
            const personObject = {
                $type$: 'Person',
                name: `${model.name} (AI)`,
                email: `${model.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}@llama.local`
            };
            const { storeVersionedObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            await storeVersionedObject(personObject);
            console.log(`[ensureLLMPersonaExists] Person ${personId} created.`);
        } else {
            console.log(`[ensureLLMPersonaExists] Person ${personId} already exists.`);
        }

        // 2. Check/Create Someone (and Profile implicitly)
        let someone = await leuteModel.getSomeone(personId);
        if (!someone) {
            console.log(`[ensureLLMPersonaExists] Someone for ${personId} not found, creating Profile and Someone...`);

            // Create Profile first
            const ownerId = getInstanceOwnerIdHash();
            if (!ownerId) {
                throw new Error("[ensureLLMPersonaExists] Could not get instance owner ID");
            }
            const ProfileModel = (await import('@refinio/one.models/lib/models/Leute/ProfileModel.js')).default;
            const profile = await ProfileModel.constructWithNewProfile(
                ownerId, personId, 'default', [], 
                [{ $type$: 'PersonName', name: `${model.name} (AI)` }]
            );
            if (!profile || !profile.idHash) {
                 throw new Error(`Failed to create Profile for Person ${personId}`);
            }
            const profileIdHash = profile.idHash;
            console.log(`[ensureLLMPersonaExists] Profile ${profileIdHash} created for Person ${personId}.`);

            // Now create the Someone with the new Profile
            const SomeoneModel = (await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js')).default;
            someone = await SomeoneModel.constructWithNewSomeone(
                personId,
                profileIdHash
            );
            if (!someone || !someone.idHash) {
                 throw new Error(`Failed to create Someone for Person ${personId} with Profile ${profileIdHash}`);
            }
            const someoneIdHash = someone.idHash;
            console.log(`[ensureLLMPersonaExists] Someone ${someoneIdHash} created for Person ${personId}.`);

            // 3. Add Someone to contacts - ONLY use the Someone ID hash for this operation
            console.log(`[ensureLLMPersonaExists] Adding Someone ${someoneIdHash} to contacts.`);
            
            // Convert to string for consistent comparison later
            const someoneIdStr = someoneIdHash.toString();
            
            // Verify Someone is not already in contacts before adding
            const others = await leuteModel.others();
            const alreadyInContacts = others.some((contact: any) => {
              // Make string comparisons robust - normalize IDs to strings
              const contactIdStr = contact.idHash?.toString();
              return contactIdStr === someoneIdStr;
            });
            
            if (!alreadyInContacts) {
              await leuteModel.addSomeoneElse(someoneIdHash);
              console.log(`[ensureLLMPersonaExists] Added Someone ${someoneIdHash} to contacts.`);
            } else {
              console.log(`[ensureLLMPersonaExists] Someone ${someoneIdHash} already in contacts, skipping addition.`);
            }
            
            // Ensure persistence before returning
            if (typeof leuteModel.saveAndLoad === 'function') {
              console.log(`[ensureLLMPersonaExists] Calling leuteModel.saveAndLoad()`);
              await leuteModel.saveAndLoad();
            } else if (typeof leuteModel.save === 'function') {
              console.log(`[ensureLLMPersonaExists] Calling leuteModel.save()`);
              await leuteModel.save();
            } else {
              console.warn('[ensureLLMPersonaExists] LeuteModel has no saveAndLoad or save method!');
            }

        } else {
             console.log(`[ensureLLMPersonaExists] Someone ${someone.idHash} for Person ${personId} already exists.`);
             
             // Even if Someone exists, check if it's in contacts and add it if not
             const someoneIdHash = someone.idHash;
             const someoneIdStr = someoneIdHash.toString();
             
             const others = await leuteModel.others();
             const alreadyInContacts = others.some((contact: any) => {
               // Make string comparisons robust - normalize IDs to strings
               const contactIdStr = contact.idHash?.toString();
               return contactIdStr === someoneIdStr;
             });
             
             if (!alreadyInContacts) {
               console.log(`[ensureLLMPersonaExists] Someone exists but not in contacts, adding ${someoneIdHash}`);
               await leuteModel.addSomeoneElse(someoneIdHash);
               console.log(`[ensureLLMPersonaExists] Added existing Someone ${someoneIdHash} to contacts.`);
             }
        }
      
        console.log(`[ensureLLMPersonaExists] Persona setup complete for ${personId}`);
        // Return the found or newly created Someone object
        if (!someone) { // Add a final check before returning
           throw new Error(`[ensureLLMPersonaExists] Critical error: Someone object is unexpectedly null/undefined before return for person ${personId}`);
        }
        return someone; 
      
  } catch (error) {
        console.error(`[ensureLLMPersonaExists] Failed to ensure persona exists for ${personId}:`, error);
        throw error; // Re-throw the error after logging
    }
}

/**
 * Helper to get the ID hash from an LLM object.
 */
async function getModelIdHash(llm: LLM, llmManager: LLMManager): Promise<SHA256IdHash<LLM>> {
    const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
    const idHash = await calculateIdHashOfObj(llm);
    if (!idHash) {
        throw new Error(`Could not calculate ID hash for LLM ${llm.name}`);
    }
    return idHash as SHA256IdHash<LLM>;
}