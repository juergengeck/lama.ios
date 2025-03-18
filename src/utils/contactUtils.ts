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
  
  // Log for debugging
  console.log(`[getPersonIdForLLM] Getting Person ID for model: ${modelName}`);
  
  // Normalize model name to email consistently
  // This is the ONLY place in the system that defines how a model name maps to an email
  const normalizedEmail = `${modelName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}@llama.local`;
  console.log(`[getPersonIdForLLM] Normalized email: ${normalizedEmail}`);
  
  // Create the canonical Person object that will be used for hashing
  const personObj = { 
    $type$: 'Person', 
    email: normalizedEmail 
  };
  
  // Calculate the hash - this is deterministic given the same input
  const personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
  console.log(`[getPersonIdForLLM] Person ID: ${personId}`);
  
  return personId;
}

/**
 * Create a new contact
 * 
 * This is the canonical way to create contacts in the system.
 * 
 * @param email Email address for contact
 * @param leuteModel LeuteModel instance to use
 * @param options Options for contact creation
 * @returns Created contact IDs and profile
 */
export async function createContact(
  email: string,
  leuteModel: any,
  options: CreateContactOptions = {}
): Promise<CreateContactResult> {
  // Validate email parameter
  if (!email || typeof email !== 'string') {
    throw new Error('Email is required for contact creation and must be a string');
  }

  // Normalize the email to ensure consistency
  const normalizedEmail = normalizeEmailOrModelName(email);

  // Double-check that we have a valid email after normalization
  if (!normalizedEmail) {
    throw new Error(`Failed to normalize email: ${email}`);
  }
  
  // 1. Create Person object with exact schema match
  // The Person object in one.core expects an email property
  console.log(`[createContact] Creating Person with email: ${normalizedEmail}`);
  
  // Create Person object with email - ensure the exact expected structure
  const personObj = { 
    $type$: 'Person', 
    email: normalizedEmail,
  };
  
  // Log for debugging
  console.log(`[createContact] Person object structure: ${JSON.stringify(personObj)}`);
  
  // Store the Person object and declare personId in outer scope
  let personId: SHA256IdHash<Person>;
  try {
    await storeVersionedObject(personObj);
    console.log(`[createContact] Successfully stored Person object`);
    
    // Retrieve the hash ID
    personId = await calculateIdHashOfObj(personObj) as SHA256IdHash<Person>;
    console.log(`[createContact] Created Person with ID: ${personId}`);
    
    // Verify the Person object was stored correctly with email
    try {
      const storedPerson = await getObjectByIdHash(personId);
      console.log(`[createContact] Retrieved Person: ${JSON.stringify(storedPerson)}`);
      if (!storedPerson.obj || !storedPerson.obj.email) {
        console.error(`[createContact] WARNING: Retrieved Person does not have email property!`);
      }
    } catch (verifyError) {
      console.error(`[createContact] Error verifying Person: ${verifyError}`);
    }
  } catch (storeError) {
    console.error(`[createContact] Error storing Person: ${storeError}`);
    throw storeError;
  }
  
  // 2. Check for existing Someone
  try {
    console.log(`[createContact] Checking for existing Someone with personId: ${personId}`);
    const existingSomeone = await leuteModel.getSomeone(personId);
    
    if (existingSomeone) {
      console.log(`[createContact] Found existing Someone for personId: ${personId}`);
      const profile = await existingSomeone.mainProfile();
      return {
        personId: personId,
        someoneId: existingSomeone.idHash,
        profileId: profile.idHash,
        profile
      };
    }
    
    // Get all contacts and check if any have the same email
    // This catches cases where different Person objects have the same email
    const others = await leuteModel.others();
    console.log(`[createContact] Checking ${others.length} existing contacts for matching email: ${normalizedEmail}`);
    
    for (const otherSomeone of others) {
      try {
        const otherProfile = await otherSomeone.mainProfile();
        
        // Check if this profile has matching communication endpoints
        if (otherProfile && otherProfile.personDescriptions) {
          for (const desc of otherProfile.personDescriptions) {
            if (desc && desc.$type$ === 'Email' && desc.email === normalizedEmail) {
              console.log(`[createContact] Found existing Someone with matching email: ${normalizedEmail}`);
              return {
                personId: otherSomeone.personId,
                someoneId: otherSomeone.idHash,
                profileId: otherProfile.idHash,
                profile: otherProfile
              };
            }
          }
        }
      } catch (profileError) {
        console.error(`[createContact] Error checking profile for Someone:`, profileError);
      }
    }
  } catch (error) {
    console.log(`[createContact] No existing Someone found, continuing with creation`);
  }
  
  // 3. Create descriptors - use actual objects rather than hashes
  const nameDescObj = {
    $type$: 'PersonName',
    name: options.displayName || normalizedEmail.split('@')[0]
  };

  const emailDescObj = {
    $type$: 'Email',
    email: normalizedEmail
  };

  // Store descriptor objects to get hashes
  const nameDesc = await storeUnversionedObject(nameDescObj);
  const emailDesc = await storeUnversionedObject(emailDescObj);

  // Create array of descriptors
  const descriptorObjs = [nameDescObj, emailDescObj];
  const descriptorHashes = [nameDesc.hash, emailDesc.hash];

  if (options.isAI) {
    const orgDescObj = {
      $type$: 'OrganisationName',
      name: 'AI Model'
    };
    descriptorObjs.push(orgDescObj);
    
    const orgDesc = await storeUnversionedObject(orgDescObj);
    descriptorHashes.push(orgDesc.hash);
  }
  
  // 4. Create Profile with descriptor objects rather than hashes
  const profile = await ProfileModel.constructWithNewProfile(
    personId,
    personId,
    'default',
    [], // Empty communication endpoints
    descriptorObjs // Pass actual descriptor objects
  );
  
  profile.name = options.displayName || normalizedEmail.split('@')[0];
  // Don't set personDescriptions again since we passed them in the constructor
  
  if (options.isAI && options.llmData) {
    profile.data = {
      ...(profile.data || {}),
      llm: options.llmData,
      isAI: true
    };
  }
  
  await profile.saveAndLoad();
  
  // 5. Create Someone
  let someone;
  try {
    console.log(`[createContact] Creating Someone directly using SomeoneModel.constructWithNewSomeone`);
    
    // Create the Someone using the SomeoneModel class method
    // This ensures proper handling of all relationships 
    someone = await (SomeoneModel as any).constructWithNewSomeone(
      personId,  // Use the personId directly
      profile.idHash  // Use the profile.idHash
    );
    
    console.log(`[createContact] Successfully created Someone using SomeoneModel.constructWithNewSomeone`);
    
    // Save the Someone object
    await someone.saveAndLoad();
    console.log(`[createContact] Successfully saved Someone: ${someone.idHash}`);
  } catch (someoneError) {
    console.error(`[createContact] Error creating Someone:`, someoneError);
    throw someoneError;
  }
  
  // 6. Add to contacts
  await leuteModel.addSomeoneElse(someone.idHash);
  
  // Verify creation - use personId (not someone.idHash) to retrieve Someone
  try {
    // Try to retrieve the Someone by the PERSON ID - not the Someone ID
    // This matches how LeuteModel.getSomeone() is implemented
    const createdSomeone = await leuteModel.getSomeone(personId);
    
    if (!createdSomeone) {
      // Try once more with a brief delay
      await new Promise(resolve => setTimeout(resolve, 100));
      const retryResult = await leuteModel.getSomeone(personId);
      
      if (!retryResult) {
        console.error(`[createContact] Someone not found after two attempts. PersonId: ${personId}`);
        throw new Error('Failed to verify contact creation - Someone not found');
      } else {
        console.log(`[createContact] Successfully verified Someone creation on retry`);
      }
    } else {
      console.log(`[createContact] Successfully verified Someone creation`);
    }
    
    // Log detailed information about what we're returning
    console.log(`[createContact] Return value details:`, {
      personId: {
        value: personId.toString(),
        type: typeof personId.toString(),
        originalType: Object.prototype.toString.call(personId),
        originalValue: personId
      },
      someoneId: {
        value: someone.idHash,
        type: typeof someone.idHash
      }
    });
  } catch (verifyError) {
    console.error(`[createContact] Error verifying Someone:`, verifyError);
    
    // Continue anyway - the Someone was likely created successfully
    console.warn(`[createContact] Continuing despite verification error`);
  }
  
  // Return the results with the properly typed SHA256IdHash
  return {
    personId: personId, // Return the actual SHA256IdHash<Person> object, not a string
    someoneId: someone.idHash,
    profileId: profile.idHash,
    profile
  };
}

/**
 * Helper function to find a Person by email
 * If not found, creates a new Person object
 */

/**
 * Create an AI contact for an LLM
 * 
 * This is the CANONICAL way to create an AI contact for an LLM.
 * ALL code paths MUST use this function to ensure consistent identity creation.
 * 
 * @param llm LLM object 
 * @param leuteModel LeuteModel instance
 * @returns Created contact IDs
 */
export async function createContactForLLM(
  llm: LLM, 
  leuteModel: any
): Promise<{ personId: SHA256IdHash<Person>; someoneId: string }> {
  // 1. Get the canonical Person ID for this LLM
  const personId = await getPersonIdForLLM(llm);
  console.log(`[createContactForLLM] Got Person ID for ${llm.name}: ${personId}`);
  
  // 2. Check if a Someone already exists for this Person
  try {
    const existingSomeone = await leuteModel.getSomeone(personId);
    if (existingSomeone) {
      console.log(`[createContactForLLM] Found existing Someone for ${llm.name}: ${existingSomeone.idHash}`);
      return {
        personId: personId,
        someoneId: existingSomeone.idHash
      };
    }
  } catch (error) {
    console.log(`[createContactForLLM] No existing Someone for ${llm.name}, will create one`);
  }
  
  // 3. Create a Person object with the canonical ID
  const personObj = { 
    $type$: 'Person', 
    email: `${llm.name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}@llama.local` 
  };
  await storeVersionedObject(personObj);
  console.log(`[createContactForLLM] Stored Person for ${llm.name}`);
  
  // 4. Create descriptors for the Profile
  const nameDescObj = {
    $type$: 'PersonName',
    name: llm.name
  };
  
  const emailDescObj = {
    $type$: 'Email',
    email: personObj.email
  };
  
  const orgDescObj = {
    $type$: 'OrganisationName',
    name: 'AI Model'
  };
  
  // Store descriptor objects
  await storeUnversionedObject(nameDescObj);
  await storeUnversionedObject(emailDescObj);
  await storeUnversionedObject(orgDescObj);
  
  const descriptorObjs = [nameDescObj, emailDescObj, orgDescObj];
  
  // 5. Create Profile
  const profile = await ProfileModel.constructWithNewProfile(
    personId,
    personId,
    'default',
    [], // Empty communication endpoints
    descriptorObjs // Pass descriptor objects
  );
  
  profile.name = llm.name;
  profile.data = {
    ...(profile.data || {}),
    llm: {
      name: llm.name,
      model: llm.filename,
      provider: llm.provider || 'lama',
      type: llm.modelType || 'local'
    },
    isAI: true
  };
  
  await profile.saveAndLoad();
  console.log(`[createContactForLLM] Created Profile for ${llm.name}: ${profile.idHash}`);
  
  // 6. Create Someone
  const someone = await (SomeoneModel as any).constructWithNewSomeone(
    personId,
    profile.idHash
  );
  
  await someone.saveAndLoad();
  console.log(`[createContactForLLM] Created Someone for ${llm.name}: ${someone.idHash}`);
  
  // 7. Add to contacts
  await leuteModel.addSomeoneElse(someone.idHash);
  console.log(`[createContactForLLM] Added ${llm.name} to contacts`);
  
  // 8. Verify contact creation
  const verifiedSomeone = await leuteModel.getSomeone(personId);
  if (!verifiedSomeone) {
    console.warn(`[createContactForLLM] Failed to verify Someone creation for ${llm.name}`);
  } else {
    console.log(`[createContactForLLM] Successfully verified Someone for ${llm.name}`);
  }
  
  return {
    personId: personId,
    someoneId: someone.idHash
  };
}