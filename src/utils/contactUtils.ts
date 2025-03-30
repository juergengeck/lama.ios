/**
 * Contact Utilities
 * 
 * Core utility functions for working with contacts in the ONE system.
 */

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
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';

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
 * Normalize a model name to an email address format
 * This ensures consistent email generation for model names
 * 
 * @param modelName The model name to normalize
 * @returns Normalized email address
 */
export function normalizeModelNameToEmail(modelName: string): string {
  if (!modelName) {
    throw new Error('[contactUtils] Cannot normalize email - model name is missing');
  }
  
  if (typeof modelName !== 'string') {
    throw new Error('[contactUtils] Cannot normalize email - model name must be a string');
  }
  
  console.log(`[DEBUG:normalizeModelNameToEmail] Input model name: "${modelName}"`);
  
  // Consistently slugify the model name
  const slugifiedName = modelName
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  console.log(`[DEBUG:normalizeModelNameToEmail] Slugified name: "${slugifiedName}"`);
  
  if (!slugifiedName) {
    throw new Error(`[contactUtils] Cannot normalize email - model name "${modelName}" produced empty slug`);
  }
  
  // Always use llama.local as the domain
  const result = `${slugifiedName}@llama.local`;
  console.log(`[DEBUG:normalizeModelNameToEmail] Final email: "${result}"`);
  
  return result;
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

/**
 * Get Person ID for an LLM
 * 
 * This is the CANONICAL way to get a Person ID for an LLM.
 * ALL code paths MUST use this function to ensure consistent identity creation.
 * 
 * @param llm LLM object or model name
 * @returns The SHA256 hash of the Person ID
 */
export async function getPersonIdForLLM(llm: LLM | string): Promise<SHA256IdHash<Person>> {
  // Get the model name - either from the object or use directly if string
  const modelName = typeof llm === 'string' ? llm : (llm.name || llm.filename || '');
  console.log(`[DEBUG:getPersonIdForLLM] Call #${Math.random().toString(36).substring(2, 15)} for model name: "${modelName}"`);
  console.log(`[DEBUG:getPersonIdForLLM] Input object type: ${typeof llm === 'string' ? 'string' : 'LLM object'}`);
  
  if (typeof llm !== 'string') {
    console.log(`[DEBUG:getPersonIdForLLM] LLM details: ${JSON.stringify({
      name: llm.name,
      filename: llm.filename,
      modelType: llm.modelType,
      provider: llm.provider,
      existingPersonId: llm.personId || 'none'
    }, null, 2)}`);
  }
  
  // Normalize model name to email consistently
  const normalizedEmail = normalizeModelNameToEmail(modelName);
  
  // Calculate the Person ID hash
  const personObj = { $type$: 'Person', email: normalizedEmail };
  const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
  console.log(`[DEBUG:getPersonIdForLLM] Generated personId: ${personId} for email: ${normalizedEmail}`);
  
  return personId;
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
  console.log(`[createContactForLLM] Creating contact for ${llmName} with ID ${llmId}`);
  
  // Step 1: Get canonical personId 
  const personId = await getPersonIdForLLM(llmName);
  
  // Step 2: Check if contact already exists
  const existing = await leuteModel.getSomeone(personId);
  if (existing) {
    console.log(`[createContactForLLM] Found existing contact for ${llmName}`);
    
    // Create a topic if requested
    if (shouldCreateTopic && topicModel) {
      console.log(`[createContactForLLM] Creating topic for existing contact ${llmName}`);
      
      // Generate topic name
      const sanitizedTopicName = (topicName || `Chat with ${llmName}`).trim();
      
      await createTopic(topicModel, {
        topicName: sanitizedTopicName,
        topicId: llmId,
        participants: [personId.toString()],
        welcomeMessage: ''
      });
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
    personId,       // personId 
    profile.idHash  // profileId
  );
  
  // Step 5: Add the Someone to contacts
  await leuteModel.addSomeoneElse(someone.idHash);
  
  // Step 6: Create a topic if requested
  if (shouldCreateTopic && topicModel) {
    console.log(`[createContactForLLM] Creating topic for new contact ${llmName}`);
    
    // Generate topic name
    const sanitizedTopicName = (topicName || `Chat with ${llmName}`).trim();
    
    await createTopic(topicModel, {
      topicName: sanitizedTopicName,
      topicId: llmId,
      participants: [personId.toString()],
      welcomeMessage: ''
    });
  }
  
  // Notify that model import is complete
  if (onModelImported) {
    onModelImported();
  }
  
  return someone.idHash;
}

interface CreateTopicParams {
  topicName: string;
  topicId?: string;
  participants?: string[];
  welcomeMessage?: string;
  owner?: string;
}

/**
 * Creates a topic and initializes it with the given parameters.
 * The topic becomes available after the welcome message is stored.
 * 
 * @param topicModel The topic model instance
 * @param params Parameters for topic creation
 * @returns The ID of the created topic
 * @throws Error if topic creation fails
 */
export async function createTopic(
  topicModel: any,
  params: CreateTopicParams
): Promise<string> {
  const { topicName, topicId, participants = [], welcomeMessage, owner } = params;
  
  // Sanitize topic name
  const sanitizedName = topicName.trim();
  if (!sanitizedName) {
    throw new Error('Topic name cannot be empty');
  }

  console.log(`[createTopic] Creating topic "${sanitizedName}" with ID ${topicId || 'auto'} and ${participants.length} participants ${owner ? `(owner: ${owner})` : ''}`);
  
  // Validate that required methods are available
  if (typeof topicModel.createGroupTopic !== 'function') {
    throw new Error('TopicModel.createGroupTopic method is required but not available');
  }
  
  if (typeof topicModel.enterTopicRoom !== 'function') {
    throw new Error('TopicModel.enterTopicRoom method is required but not available');
  }
  
  // Create the topic using the available API method (createGroupTopic)
  let topic;
  try {
    // Generate a topic ID if not provided
    const finalTopicId = topicId || `topic-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    
    // Create the topic with the owner if provided
    if (owner) {
      // Try with owner parameter
      topic = await topicModel.createGroupTopic(sanitizedName, finalTopicId, owner);
    } else {
      // Standard call without owner
      topic = await topicModel.createGroupTopic(sanitizedName, finalTopicId);
    }
  } catch (error) {
    console.error(`[createTopic] Error creating topic: ${error}`);
    throw new Error(`Failed to create topic: ${error}`);
  }
  
  if (!topic) {
    throw new Error('Failed to create topic - returned null');
  }

  console.log(`[createTopic] Topic created successfully with ID ${topic.id}`);
    
  // Enter the topic room
  const topicRoom = await topicModel.enterTopicRoom(topic.id);
  if (!topicRoom) {
    throw new Error('Failed to enter topic room');
  }

  // Send initialization message to trigger storage events
  const initMessage = welcomeMessage || `Topic "${sanitizedName}" created`;
  
  // Use sendMessage for initialization
  if (typeof topicRoom.sendMessage === 'function') {
    await topicRoom.sendMessage(initMessage);
    console.log(`[createTopic] Sent welcome message to topic ${topic.id}`);
  } else {
    console.warn(`[createTopic] Warning: Could not send welcome message to topic ${topic.id}`);
  }

  // Add participants after topic is registered
  if (participants.length > 0) {
    if (typeof topicRoom.addParticipants === 'function') {
      await topicRoom.addParticipants(participants);
      console.log(`[createTopic] Added ${participants.length} participants to topic ${topic.id} via topicRoom.addParticipants`);
    } else if (typeof topicModel.addParticipantsToTopic === 'function') {
      await topicModel.addParticipantsToTopic(topic.id, participants);
      console.log(`[createTopic] Added ${participants.length} participants to topic ${topic.id} via addParticipantsToTopic`);
    } else {
      console.warn(`[createTopic] Warning: Could not add participants to topic ${topic.id}`);
    }
  }

  return topic.id;
}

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
 * Deduplicate Someone objects based on their Person ID
 * This ensures we only have one contact per unique Person
 * 
 * @param contacts Array of Someone objects from leuteModel.others()
 * @returns Deduplicated array keeping only the most recent Someone per Person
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
        const personIdStr = personId.toString();
        const timestamp = contact.modified || contact.created || 0;
        
        // If this is a newer Someone for the same Person ID, use this one
        if (!personIdToSomeone.has(personIdStr) || 
            personIdToSomeone.get(personIdStr)!.timestamp < timestamp) {
          personIdToSomeone.set(personIdStr, {
            someone: contact,
            timestamp
          });
        }
      }
    } catch (error) {
      console.error(`[deduplicateByPersonId] Error processing contact:`, error);
    }
  }
  
  // Extract the deduplicated Someone objects
  const deduplicated = Array.from(personIdToSomeone.values()).map(entry => entry.someone);
  
  console.log(`[deduplicateByPersonId] Original: ${contacts.length}, Deduplicated: ${deduplicated.length}`);
  return deduplicated;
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