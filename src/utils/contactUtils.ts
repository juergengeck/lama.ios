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
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from '../types/llm';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';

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
  
  // Consistently slugify the model name
  const slugifiedName = modelName
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  if (!slugifiedName) {
    throw new Error(`[contactUtils] Cannot normalize email - model name "${modelName}" produced empty slug`);
  }
  
  // Always use llama.local as the domain
  return `${slugifiedName}@llama.local`;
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
  const input = (emailOrModelName || '').trim();
  
  // If it's already a valid email address, return it normalized
  if (input.includes('@')) {
    return input.toLowerCase();
  }
  
  // For model names, create a consistent email format
  // Remove special characters, limit length, and add domain
  const sanitized = input
    .replace(/[^a-zA-Z0-9]/g, '') // Remove special chars
    .toLowerCase()                 // Make lowercase
    .substring(0, 30);             // Limit length
  
  // Return as email format
  return `${sanitized}@llama.local`;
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
  
  // Normalize model name to email consistently
  const normalizedEmail = normalizeModelNameToEmail(modelName);
  
  // Calculate the Person ID hash
  return await calculateIdHashOfObj({ $type$: 'Person', email: normalizedEmail }) as SHA256IdHash<Person>;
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
  const normalizedEmail = normalizeEmailOrModelName(email);
  
  // 1. Create Person object with email
  const personObj = { $type$: 'Person', email: normalizedEmail };
  await storeVersionedObject(personObj);
  const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
  
  // 2. Check for existing Someone
  const existingSomeone = await leuteModel.getSomeone(personId);
  
  if (existingSomeone) {
    const profile = await existingSomeone.mainProfile();
    return {
      personId,
      someoneId: existingSomeone.idHash,
      profileId: profile.idHash,
      profile
    };
  }
  
  // 3. Create descriptors
  const nameDescObj = {
    $type$: 'PersonName',
    name: options.displayName || normalizedEmail.split('@')[0]
  };

  const emailDescObj = {
    $type$: 'Email',
    email: normalizedEmail
  };

  // Store descriptor objects to get hashes
  await storeUnversionedObject(nameDescObj);
  await storeUnversionedObject(emailDescObj);
  
  // Create array of descriptors
  const descriptorObjs = [nameDescObj, emailDescObj];
  
  if (options.isAI) {
    const orgDescObj = {
      $type$: 'OrganisationName',
      name: 'AI Model'
    };
    descriptorObjs.push(orgDescObj);
    await storeUnversionedObject(orgDescObj);
  }
  
  // 4. Create Profile with descriptor objects
  const profile = await ProfileModel.constructWithNewProfile(
    personId,
    personId,
    'default',
    [], // Empty communication endpoints
    descriptorObjs // Pass actual descriptor objects
  );
  
  profile.name = options.displayName || normalizedEmail.split('@')[0];
  
  if (options.isAI && options.llmData) {
    profile.data = {
      ...(profile.data || {}),
      llm: options.llmData,
      isAI: true
    };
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
 * Create an AI contact for an LLM
 * 
 * This is the CANONICAL way to create an AI contact for an LLM.
 * ALL code paths MUST use this function to ensure consistent identity creation.
 * 
 * @param llm LLM object 
 * @param leuteModel LeuteModel instance
 * @param options Additional options
 * @returns Created contact IDs
 */
export async function createContactForLLM(
  llm: LLM, 
  leuteModel: any,
  options?: {
    createTopic?: boolean;
    topicModel?: any;
    topicName?: string;
  }
): Promise<{ personId: SHA256IdHash<Person>; someoneId: string; topicId?: string }> {
  // 1. Get the canonical Person ID for this LLM
  const personId = await getPersonIdForLLM(llm);
  
  // 2. Create the contact using our standard contact creation function
  const contact = await createContact(
    typeof llm === 'string' ? llm : (llm.name || llm.filename || ''),
    leuteModel,
    {
      displayName: llm.name,
      isAI: true,
      llmData: {
        name: llm.name,
        provider: llm.provider,
        type: llm.modelType,
        model: llm.filename
      }
    }
  );
  
  // 3. Create topic if requested
  let topicId: string | undefined;
  if (options?.createTopic && options.topicModel) {
    try {
      topicId = await createTopicForLLM(
        options.topicModel,
        contact.personId,
        contact.someoneId,
        options.topicName || `Chat with ${llm.name}`
      );
    } catch (error) {
      console.error('Failed to create topic for LLM:', error);
    }
  }
  
  return {
    personId: contact.personId,
    someoneId: contact.someoneId,
    topicId
  };
}

/**
 * Create a topic for communication with an LLM
 * 
 * @param topicModel TopicModel instance
 * @param personId Person ID
 * @param someoneId Someone ID
 * @param topicName Name of the topic
 * @returns Topic ID
 */
async function createTopicForLLM(
  topicModel: any,
  personId: SHA256IdHash<Person>,
  someoneId: string,
  topicName: string = "Chat with AI"
): Promise<string> {
  if (!topicModel) {
    throw new Error('TopicModel is required to create a topic');
  }
  
  // Get the ChannelManager from the TopicModel
  const channelManager = (topicModel as any).channelManager;
  if (!channelManager) {
    throw new Error('ChannelManager not available from TopicModel');
  }
  
  // Check if a topic with this name already exists
  try {
    // Generate a consistent topicId for this AI chat
    const topicId = `AI_Chat_${personId}`;
    
    // Check if topic already exists
    const existingTopic = await topicModel.topics.queryById(topicId);
    if (existingTopic) {
      console.log(`[createTopicForLLM] Found existing topic: ${existingTopic.id}`);
      
      // Ensure the Someone is a participant
      if (existingTopic.addParticipant) {
        await existingTopic.addParticipant(someoneId);
        await existingTopic.saveAndLoad();
      }
      
      return existingTopic.id;
    }
    
    // Create the topic using the createGroupTopic method if available
    if (typeof topicModel.createGroupTopic === 'function') {
      // First make sure the channel exists and is in cache
      const channelInfoIdHash = await channelManager.createChannel(topicId);
      const channelInfo = await channelManager.getObjects({
        channelInfoIdHash: channelInfoIdHash
      });
      
      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Failed to get channel info for topic ${topicId}`);
      }
      
      // Now create the topic
      const topic = await topicModel.createGroupTopic(topicName);
      
      // Add the Someone to the topic
      if (topic?.addParticipant) {
        await topic.addParticipant(someoneId);
        await topic.saveAndLoad();
      }
      
      return topic.id;
    }
    
    throw new Error('TopicModel.createGroupTopic is required to create a topic - fallback not supported');
  } catch (error) {
    console.error('[createTopicForLLM] Error creating topic:', error);
    throw error;
  }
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
    if (profile.data && profile.data.name) {
      return profile.data.name;
    }
    
    // Check profile.name
    if (profile.name) {
      return profile.name;
    }
    
    // Check personDescriptions for PersonName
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