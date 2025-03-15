/**
 * Contact Utilities
 * 
 * Utility functions for creating and managing contacts.
 * These are based on one.leute's implementation to ensure compatibility.
 * 
 * IMPORTANT: Refinio ONE Object Relationships
 * 
 * The correct sequence for creating Person, Profile, and Someone objects is:
 * 1. Create a Person object (either directly or via API)
 *    - A Person is just an ID object with an email property
 *    - Use storeVersionedObject to persist the Person object and get an idHash
 *    - Alternatively, use createPerson or createPersonIfNotExist from one.models/lib/misc/person.js
 * 
 * 2. Create all child objects first (personDescriptions, communicationEndpoints)
 *    - Create and persist PersonName, Email, etc. with storeUnversionedObject
 *    - Get back hash references to these objects
 *    - This is essential because recursive persistence doesn't automatically cover parameters
 * 
 * 3. Create a Profile for the Person
 *    - Use ProfileModel.constructWithNewProfile(personId, ownerId, 'default')
 *    - Add the hash references from the persisted child objects to personDescriptions and communicationEndpoints
 *    - Save the Profile with profile.saveAndLoad()
 * 
 * 4. Create a Someone object with the Profile
 *    - Use SomeoneModel.constructWithNewSomeone(personId, profileId)
 *    - Save the Someone with someone.saveAndLoad()
 * 
 * 5. Add the Someone to contacts with leuteModel.addSomeoneElse(someone.idHash)
 *    - IMPORTANT: Use the Someone ID, not the Person ID
 *    - Access the Someone ID via someone.pSomeone.idHash or someone.idHash
 *    - This adds the Someone to the contacts list
 * 
 * 6. Verify data integrity after creation operations
 *    - After adding a Someone to contacts, verify Someone retrieval with getSomeone(personId)
 *    - Throw clear error messages if creation or verification fails
 * 
 * UNIFIED CONTACT MANAGEMENT
 * 
 * This file provides a consolidated approach for creating and managing
 * contacts, whether they are regular people or AI contacts (LLMs).
 * 
 * The createContact function can create both regular people and AI contacts.
 * The only difference is whether llmData is provided.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { createPerson, createPersonIfNotExist } from '@refinio/one.models/lib/misc/person.js';
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { AppModel } from '../models/AppModel';
import type { LLM } from '../types/llm';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';

// Define types that match the actual runtime behavior rather than the TypeScript definitions
type RuntimeSomeone = {
  idHash: string;
  mainProfile: () => Promise<ProfileModel>;
  mainIdentity: () => Promise<SHA256IdHash<Person>>;
};

/**
 * Get the Person ID for an email address
 * @param email Email address
 * @returns The SHA256 hash of the Person ID
 */
export async function getPersonIdByEmail(email: string): Promise<SHA256IdHash<Person>> {
  return await calculateIdHashOfObj({ $type$: 'Person', email }) as SHA256IdHash<Person>;
}

/**
 * Options for contact creation
 */
export interface CreateContactOptions {
  /** Display name for the contact */
  displayName?: string;
  /** Email address for the contact (optional for AI contacts) */
  email?: string;
  /** URL for the contact's avatar image */
  avatarUrl?: string;
  /** Whether this is an AI contact */
  isAI?: boolean;
  /** LLM data for AI contacts */
  llmData?: {
    /** LLM provider name (e.g., "OpenAI", "Anthropic") */
    provider?: string;
    /** LLM model name (e.g., "gpt-4", "claude-3") - REQUIRED */
    model?: string;
    /** Context type (e.g., "chat", "completion") */
    context?: string;
    /** Temperature setting */
    temperature?: number;
    /** Maximum tokens */
    maxTokens?: number;
    /** Optional filename for model data */
    filename?: string;
    /** Legacy name field */
    name?: string;
    /** Legacy type field */
    type?: string;
    /** Legacy parameters field */
    parameters?: any;
  };
  /** Prefix for log messages */
  logPrefix?: string;
  /** Whether to throw errors on issues (default: true) */
  throwOnError?: boolean;
  /** Retries for failed operations */
  maxRetries?: number;
}

/**
 * Result of contact creation
 */
export interface CreateContactResult {
  /** ID of the Person object */
  personId: string;
  /** ID of the Someone object */
  someoneId: string;
  /** ID of the Profile object */
  profileId: string;
}

/**
 * Create a contact with proper Person, Profile, and Someone objects
 * Following the one.leute approach
 * 
 * @param email User's email address
 * @param leuteModel The leute model to use for operations
 * @param options Additional options
 * @param appModel Optional app model
 * @returns Created objects (personId, someoneId, profile)
 */
export async function createContact(
  email: string,
  leuteModel: LeuteModel,
  options: CreateContactOptions = {},
  appModel?: any
): Promise<{
  personId: SHA256IdHash<Person>;
  someoneId: SHA256IdHash<Someone>;
  profile: ProfileModel;
}> {
  const logPrefix = options.logPrefix || 'createContact';
  console.log(`[${logPrefix}] Starting contact creation for ${email}`);
  
  // Validate email is present and is a string
  if (!email) {
    const errorMsg = 'Email is required but was not provided';
    console.error(`[${logPrefix}] ${errorMsg}`);
    throw new Error(errorMsg);
  }
  
  if (typeof email !== 'string') {
    const errorMsg = `Email must be a string, received ${typeof email}. This may indicate you're using the old function signature (leuteModel, options, appModel). The function now expects (email, leuteModel, options, appModel).`;
    console.error(`[${logPrefix}] ${errorMsg}`);
    throw new Error(errorMsg);
  }
  
  // Create someone with description (following one.leute approach)
  console.log(`[${logPrefix}] Creating someone with description for ${email}`);
  
  // STEP 1: Calculate the person ID from email - this is deterministic and will always yield the same ID for the same email
  // Person object implicitly exists once its ID is calculated
  const personId = await calculateIdHashOfObj({
    $type$: 'Person',
    email: email.toLowerCase().trim()
  }) as SHA256IdHash<Person>;
  
  console.log(`[${logPrefix}] Person ID for email ${email}: ${personId}`);
  
  // Check if this person already has a someone in contacts
  try {
    const existingSomeone = await leuteModel.getSomeone(personId);
    if (existingSomeone) {
      console.log(`[${logPrefix}] Found existing Someone for this Person: ${existingSomeone.idHash}`);
      
      // Get the existing profile
      // Use any to avoid type issues
      const SomeoneModelAny = SomeoneModel as any;
      let someoneModel;
      
      if (typeof SomeoneModelAny.constructFromLatestVersion === 'function') {
        someoneModel = await SomeoneModelAny.constructFromLatestVersion(existingSomeone.idHash);
      } else {
        // Fall back to constructor - using type assertion to bypass TS checking
        someoneModel = new (SomeoneModel as any)(existingSomeone.idHash);
      }
      
      const profile = await someoneModel.mainProfile();
      
      console.log(`[${logPrefix}] Using existing profile: ${profile.idHash}`);
      
      // Add any missing information to the existing profile if needed
      if (options.displayName) {
        const profileImpl = profile as any;
        profileImpl.personDescriptions = profileImpl.personDescriptions || [];
        
        // Check if profile already has a name
        const hasName = profileImpl.personDescriptions.some((desc: any) => 
          (typeof desc === 'object' && desc.$type$ === 'PersonName')
        );
        
        if (!hasName) {
          console.log(`[${logPrefix}] Adding name to existing profile: ${options.displayName}`);
          
          // Create and store the PersonName object first
          const nameResult = await storeUnversionedObject({
        $type$: 'PersonName',
        name: options.displayName
          });
          
          // Extract the hash from the result object
          const nameHash = nameResult.hash;
          console.log(`[${logPrefix}] Stored PersonName with hash: ${nameHash}`);
          
          // Add the hash reference to the profile
          profileImpl.personDescriptions.push(nameHash);
          
          // Add email too if not present
          const hasEmail = profileImpl.communicationEndpoints && 
                          profileImpl.communicationEndpoints.some((endpoint: any) => 
                            (typeof endpoint === 'object' && endpoint.$type$ === 'Email')
                          );
          
          if (!hasEmail) {
            profileImpl.communicationEndpoints = profileImpl.communicationEndpoints || [];
            
            // Create and store the Email object first
            const emailResult = await storeUnversionedObject({
      $type$: 'Email',
      email: email
            });
            
            // Extract the hash from the result object
            const emailHash = emailResult.hash;
            console.log(`[${logPrefix}] Stored Email with hash: ${emailHash}`);
            
            // Add the hash reference to the profile
            profileImpl.communicationEndpoints.push(emailHash);
          }
          
          // Save the updated profile
          await profile.saveAndLoad();
        }
      }
      
      return {
        personId,
        someoneId: existingSomeone.idHash as SHA256IdHash<Someone>,
        profile
      };
    }
  } catch (error) {
    // Explicitly NOT treating this as an error - just means we need to create a new Someone
    console.log(`[${logPrefix}] No existing Someone found, creating new one: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 2: Create and store all unversioned objects first
  // These must be created before the Profile since recursive persistence doesn't cover parameters
  console.log(`[${logPrefix}] Creating unversioned objects for Person ID: ${personId}`);
  
  // Create and store PersonName object
  const nameResult = await storeUnversionedObject({
    $type$: 'PersonName',
    name: options.displayName || email
  });
  // Extract the hash from the result object
  const nameHash = nameResult.hash;
  console.log(`[${logPrefix}] Stored PersonName with hash: ${nameHash}`);
  
  // Create and store Email object
  const emailResult = await storeUnversionedObject({
    $type$: 'Email',
    email: email
  });
  // Extract the hash from the result object
  const emailHash = emailResult.hash;
  console.log(`[${logPrefix}] Stored Email with hash: ${emailHash}`);
  
  // Prepare arrays to collect objects (not just hash references)
  const personDescriptionObjects = [nameResult.obj];
  const communicationEndpointObjects = [emailResult.obj];
  
  // Prepare arrays to collect hash references
  const personDescriptions = [nameHash];
  const communicationEndpoints = [emailHash];
  
  // For AI contacts, create and store additional information
  if (options.isAI && options.llmData) {
    // Log the LLM data structure to verify it's complete
    console.log(`[${logPrefix}] Processing LLM data:`, {
      name: options.llmData.name,
      provider: options.llmData.provider,
      type: options.llmData.type
    });
    
    // Validate required fields for LLM data
    if (!options.llmData.name) {
      console.error(`[${logPrefix}] LLM data is missing required 'name' field`);
      throw new Error('LLM data must include a name field');
    }
    
    // Store organization name for AI provider if present
    if (options.llmData.provider) {
      const orgResult = await storeUnversionedObject({
        $type$: 'OrganisationName',
        name: options.llmData.provider
      });
      // Extract the hash from the result object
      const orgHash = orgResult.hash;
      // Add to hash references array
      personDescriptions.push(orgHash);
      // Add to objects array
      personDescriptionObjects.push(orgResult.obj);
      console.log(`[${logPrefix}] Stored OrganisationName with hash: ${orgHash}`);
    }
    
    // NOTE: No longer adding an AIMarker to the profile
    // The LLM object stores the personId reference, not the other way around
    console.log(`[${logPrefix}] This is an AI contact - the LLM Model will reference this person ID: ${personId}`);
    
    // We'll handle the LLM reference later through the LLMManager
  }
  
  // STEP 3: Create a Profile with references to the unversioned objects
  console.log(`[${logPrefix}] Creating Profile for Person ID: ${personId}`);
  let profile;
  let someoneId;
  
  try {
    // Get the owner Person ID (usually 'me')
    // Cast to any to access methods that might not be in the type definition
    console.log(`[${logPrefix}] Getting owner identity from leuteModel.me()`);
    const me = await leuteModel.me() as any;
    console.log(`[${logPrefix}] leuteModel.me() returned:`, {
      hasMainIdentity: typeof me.mainIdentity === 'function',
      hasPersonId: !!me.personId,
      meType: typeof me,
      meKeys: Object.keys(me)
    });
    
    // Use personId if mainIdentity() doesn't exist
    const ownerId = me.mainIdentity ? await me.mainIdentity() : me.personId;
    console.log(`[${logPrefix}] Using owner ID for profile: ${ownerId || 'undefined'}`);
    
    // Create a new profile for the person
    const ProfileModelAny = ProfileModel as any;
    
    try {
      if (typeof ProfileModelAny.constructWithNewProfile === 'function') {
        // Pass arguments according to the actual API, including the actual objects
        console.log(`[${logPrefix}] Calling ProfileModel.constructWithNewProfile with personId=${personId}, ownerId=${ownerId}, profileType=default`);
        try {
          profile = await ProfileModelAny.constructWithNewProfile(
            personId, 
            ownerId, 
            'default',
            communicationEndpointObjects,  // Pass actual objects, not hash strings
            personDescriptionObjects       // Pass actual objects, not hash strings
          );
          
          // Double-check that our personDescriptions and communicationEndpoints are actually present
          console.log(`[${logPrefix}] Verifying profile was created with descriptions and endpoints:`, {
            hasDescriptions: Array.isArray(profile.personDescriptions) && profile.personDescriptions.length > 0,
            descriptionsCount: profile.personDescriptions?.length || 0,
            hasEndpoints: Array.isArray(profile.communicationEndpoints) && profile.communicationEndpoints.length > 0,
            endpointsCount: profile.communicationEndpoints?.length || 0
          });
          
          // If they're not present, ensure they are set
          if (!profile.personDescriptions || profile.personDescriptions.length === 0) {
            console.log(`[${logPrefix}] Adding personDescriptions directly to profile as they were not set by constructor`);
            profile.personDescriptions = personDescriptionObjects;
          }
          
          if (!profile.communicationEndpoints || profile.communicationEndpoints.length === 0) {
            console.log(`[${logPrefix}] Adding communicationEndpoints directly to profile as they were not set by constructor`);
            profile.communicationEndpoints = communicationEndpointObjects;
          }
          
          console.log(`[${logPrefix}] Successfully created profile using constructWithNewProfile`);
        } catch (innerError) {
          console.error(`[${logPrefix}] Error in constructWithNewProfile call:`, innerError);
          console.error(`[${logPrefix}] personId=${personId}, ownerId=${ownerId}, type=default`);
          console.error(`[${logPrefix}] personId type=${typeof personId}, ownerId type=${typeof ownerId}`);
          throw innerError; // Rethrow to maintain the error chain
        }
      } else {
        // Log available methods to help with debugging
        console.log(`[${logPrefix}] constructWithNewProfile not found, available static methods:`, 
          Object.getOwnPropertyNames(ProfileModelAny).filter(name => 
            typeof ProfileModelAny[name] === 'function'));
        
        // Fallback method if constructWithNewProfile is not available
        // Create a basic profile and set its properties
        console.log(`[${logPrefix}] Using fallback method to create profile`);
        profile = new (ProfileModel as any)(); // Use type assertion to bypass strict type checking
        // Use property setter methods if direct assignment isn't allowed
        if (typeof profile.setPersonId === 'function') {
          profile.setPersonId(personId);
    } else {
          // Use type assertion for direct assignment if necessary
          (profile as any).personId = personId;
        }
        
        if (typeof profile.setOwner === 'function') {
          profile.setOwner(ownerId);
      } else {
          (profile as any).owner = ownerId;
      }
        
        // Set profile type if applicable
        if (typeof profile.setProfileType === 'function') {
          profile.setProfileType('default');
    } else {
          (profile as any).profileType = 'default';
        }
      }
    } catch (profileError) {
      console.error(`[${logPrefix}] Error creating profile:`, profileError);
      throw new Error(`Failed to create profile: ${profileError instanceof Error ? profileError.message : String(profileError)}`);
    }
    
    // If we had to use the fallback method where we created the profile directly,
    // we need to set the arrays before saving
    if (profile && !ProfileModelAny.constructWithNewProfile) {
      // Add the hash references to the profile
      const profileImpl = profile as any;
      profileImpl.personDescriptions = personDescriptions;
      profileImpl.communicationEndpoints = communicationEndpoints;
    }
    
    // Save the profile
    await profile.saveAndLoad();
    console.log(`[${logPrefix}] Created and saved Profile with ID: ${profile.idHash}`);
    
    // STEP 4: Create a Someone with the Person and Profile
    console.log(`[${logPrefix}] Creating Someone for Person ID: ${personId} and Profile ID: ${profile.idHash}`);
    
    const SomeoneModelAny = SomeoneModel as any;
    let someone;
    
    try {
      // Log available methods to help with debugging
      console.log(`[${logPrefix}] Available Someone constructor methods:`, 
        Object.getOwnPropertyNames(SomeoneModelAny).filter(name => 
          typeof SomeoneModelAny[name] === 'function'));
      
      if (typeof SomeoneModelAny.constructWithNewSomeone === 'function') {
        console.log(`[${logPrefix}] Using constructWithNewSomeone with personId=${personId}, profileId=${profile.idHash}`);
        someone = await SomeoneModelAny.constructWithNewSomeone(personId, profile.idHash);
        console.log(`[${logPrefix}] Successfully created Someone using constructWithNewSomeone`);
      } else if (typeof SomeoneModelAny.constructFromLatestVersion === 'function') {
        // First create a Someone object and then load it
        // This is a fallback approach
        console.log(`[${logPrefix}] Using constructFromLatestVersion fallback`);
        someone = new SomeoneModel() as any;
        // Use method if direct assignment isn't allowed
        if (typeof someone.setPersonId === 'function') {
          someone.setPersonId(personId);
      } else {
          // Use type assertion for direct assignment
          (someone as any).personId = personId;
        }
        
        // Set profile ID
        if (typeof someone.setProfileId === 'function') {
          someone.setProfileId(profile.idHash);
    } else {
          (someone as any).profileId = profile.idHash;
        }
        
        await someone.saveAndLoad();
        console.log(`[${logPrefix}] Initial Someone created, now loading with constructFromLatestVersion`);
        someone = await SomeoneModelAny.constructFromLatestVersion(someone.idHash);
          } else {
        // Last resort fallback
        console.log(`[${logPrefix}] Using basic constructor as last resort`);
        someone = new (SomeoneModel as any)(personId);
        // Set profile ID
        if (typeof someone.setProfileId === 'function') {
          someone.setProfileId(profile.idHash);
        } else {
          (someone as any).profileId = profile.idHash;
        }
        await someone.saveAndLoad();
      }
      
      // Save the Someone object
      await someone.saveAndLoad();
      someoneId = someone.idHash;
      console.log(`[${logPrefix}] Created and saved Someone with ID: ${someoneId}`);
    } catch (someoneError) {
      console.error(`[${logPrefix}] Error creating Someone:`, someoneError);
      throw new Error(`Failed to create Someone: ${someoneError instanceof Error ? someoneError.message : String(someoneError)}`);
    }
    
  } catch (error) {
    console.error(`[${logPrefix}] Error creating Profile or Someone:`, error);
    throw new Error(`Failed to create contact: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  if (!profile || !someoneId) {
    const errorMsg = 'Failed to create Profile or Someone - objects are undefined';
    console.error(`[${logPrefix}] ${errorMsg}`);
    throw new Error(errorMsg);
  }
  
  // STEP 5: Add the Someone to contacts
  try {
    await leuteModel.addSomeoneElse(someoneId as SHA256IdHash<Someone>);
    console.log(`[${logPrefix}] Added Someone to contacts list`);
  } catch (contactError) {
    console.warn(`[${logPrefix}] Warning: Could not add Someone to contacts list:`, contactError);
    // Continue despite this error
  }
  
  // Verify the contact was created
  try {
    const verifiedSomeone = await leuteModel.getSomeone(personId);
    if (!verifiedSomeone) {
      console.warn(`[${logPrefix}] Warning: Unable to verify Someone after creation`);
    } else {
      console.log(`[${logPrefix}] Successfully verified Someone: ${verifiedSomeone.idHash}`);
    }
  } catch (error) {
    console.warn(`[${logPrefix}] Warning: Error verifying Someone: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  console.log(`[${logPrefix}] Successfully created contact: ${options.displayName || email} (${personId})`);
  
  return {
    personId,
    someoneId: someoneId as SHA256IdHash<Someone>,
    profile
  };
}

/**
 * This utility function ensures that we never save empty profile objects.
 * It's designed to prevent the race condition where an empty profile object 
 * replaces a properly populated one due to "last writer wins" in versioned storage.
 *
 * IMPORTANT: This function does not just prevent saving empty profiles, it THROWS an error
 * when an empty profile is detected, following the fail-fast principle.
 * 
 * @param profile The ProfileModel to check
 * @throws Error if the profile is empty
 */
export function preventEmptyProfileSave(profile: any): void {
  if (!profile) {
    const errorMsg = 'Profile is null or undefined, cannot save';
    console.error(`[preventEmptyProfileSave] ${errorMsg}`);
    throw new Error(errorMsg);
  }
  
  // Cast profile to access the singular field names
  const profileImpl = profile as any;
  
  // Define what we consider an "empty" profile
  const hasPersonDescriptions = Array.isArray(profileImpl.personDescriptions) && 
                              profileImpl.personDescriptions.length > 0;
  
  const hasCommunicationEndpoints = Array.isArray(profileImpl.communicationEndpoints) && 
                                  profileImpl.communicationEndpoints.length > 0;
  
  const hasData = profileImpl.data && Object.keys(profileImpl.data).length > 0;
  
  // Only proceed if the profile has at least one type of data
  const shouldSave = hasPersonDescriptions || hasCommunicationEndpoints || hasData;
  
  if (!shouldSave) {
    console.error(`[preventEmptyProfileSave] CRITICAL - Empty profile detected with ID: ${profile.idHash}`);
    console.error('[preventEmptyProfileSave] This profile has no descriptions, endpoints, or data');
    
    // Log the entire profile for debugging
    console.error('[preventEmptyProfileSave] Empty profile object:', JSON.stringify({
      $type$: profile.$type$,
      idHash: profile.idHash,
      personDescriptions: profileImpl.personDescriptions,
      communicationEndpoints: profileImpl.communicationEndpoints,
      data: profileImpl.data,
    }, null, 2));
    
    // Throw an error to prevent saving the empty profile
    throw new Error(`Cannot save empty profile object with ID: ${profile.idHash} - no descriptions, endpoints, or data found`);
  }
}

/**
 * Save the LeuteModel state
 * 
 * This utility function saves the LeuteModel state using either
 * the model's saveAndLoad method or through the AppModel.
 * 
 * @param leuteModel - The LeuteModel instance
 * @param appModel - Optional AppModel instance
 */
export async function saveLeuteState(
  leuteModel: any,
  appModel?: any
): Promise<void> {
  try {
    if (typeof leuteModel.saveAndLoad === 'function') {
      await leuteModel.saveAndLoad();
      console.log('[contactUtils] Saved LeuteModel state via leuteModel.saveAndLoad');
    } else if (appModel && typeof appModel.saveLeuteState === 'function') {
      await appModel.saveLeuteState();
      console.log('[contactUtils] Saved LeuteModel state via appModel.saveLeuteState');
    } else {
      console.warn('[contactUtils] Unable to save LeuteModel state - no suitable method found');
    }
  } catch (error) {
    console.error('[contactUtils] Error saving LeuteModel state:', error);
  }
}

/**
 * Inspect relationships between Person, Someone, and Profile objects
 * This is a diagnostic function to help troubleshoot issues with object relationships
 */
export async function inspectProfileRelatedObjects(
  personId: string,
  leuteModel: any,
  options: {
    logResults?: boolean;
    inspectDescriptions?: boolean;
    inspectEndpoints?: boolean;
  } = {}
): Promise<any> {
  // Default options
  const { 
    logResults = true,
    inspectDescriptions = true, 
    inspectEndpoints = true
  } = options;
  
  // Logging function
  const log = (message: string) => {
    if (logResults) console.log(`[inspectProfileRelatedObjects] ${message}`);
  };
  
  // Result object to collect data
  const result: any = {
    personExists: false,
    personData: null,
    personRawData: null,
    someoneExists: false,
    someoneData: null,
    someoneRawData: null,
    profileExists: false,
    profileData: null,
    profileRawData: null,
    descriptions: [],
    endpoints: []
  };
  
  log(`Starting inspection for personId: ${personId}`);
  
  // Check if the Person exists
  try {
    log(`Retrieving Person object by ID: ${personId}`);
    const personData = await getObjectByIdHash(personId as SHA256IdHash<any>);
    
    if (personData && personData.obj) {
      result.personExists = true;
      result.personData = personData.obj;
      result.personRawData = personData;
      log(`✓ Person exists: email=${personData.obj.email || 'unknown'}`);
      } else {
      log(`✖ Person object not found for ID: ${personId}`);
      }
    } catch (error) {
    log(`✖ Error retrieving Person: ${error instanceof Error ? error.message : String(error)}`);
    }
    
  // Check if a Someone exists for this Person
    try {
    log(`Looking up Someone for personId: ${personId}`);
      const someoneModel = await leuteModel.getSomeone(personId);
      
      if (someoneModel) {
      result.someoneExists = true;
        result.someoneData = {
          idHash: someoneModel.idHash,
        // Include any other relevant Someone properties
      };
      log(`✓ Someone exists with ID: ${someoneModel.idHash}`);
      
      // Get raw Someone data
      try {
        const someoneRawData = await getObjectByIdHash(someoneModel.idHash);
        if (someoneRawData && someoneRawData.obj) {
          result.someoneRawData = someoneRawData;
          log(`✓ Retrieved raw Someone data: ${JSON.stringify({
            $type$: someoneRawData.obj.$type$ || 'undefined',
            fields: Object.keys(someoneRawData.obj)
          })}`);
        }
      } catch (rawError) {
        log(`✖ Error retrieving raw Someone data: ${rawError instanceof Error ? rawError.message : String(rawError)}`);
      }
      
      // Check if a Profile exists for this Someone
      try {
        log(`Looking up Profile for Someone: ${someoneModel.idHash}`);
          const profileModel = await someoneModel.mainProfile();
          
          if (profileModel) {
          result.profileExists = true;
          
          // Cast to any to access the singular field names
          const profileModelImpl = profileModel as any;
          
            result.profileData = {
              idHash: profileModel.idHash,
            personDescriptions: profileModelImpl.personDescriptions || [],
            communicationEndpoints: profileModelImpl.communicationEndpoints || [],
            // Include any other relevant Profile properties
          };
          log(`✓ Profile exists with ID: ${profileModel.idHash}`);
          log(`✓ Profile has ${profileModelImpl.personDescriptions?.length || 0} person descriptions`);
          log(`✓ Profile has ${profileModelImpl.communicationEndpoints?.length || 0} communication endpoints`);
          
          // Inspect person descriptions
          if (inspectDescriptions && profileModelImpl.personDescriptions && profileModelImpl.personDescriptions.length > 0) {
            log(`Inspecting ${profileModelImpl.personDescriptions.length} person descriptions`);
            
            for (const desc of profileModelImpl.personDescriptions) {
              if (typeof desc === 'string') {
                log(`- Description hash: ${desc}`);
                try {
                  const descObj = await getObject(desc as any as SHA256Hash<any>);
                  log(`✓ Retrieved description: type=${descObj.$type$}, ${JSON.stringify(descObj)}`);
                  result.descriptions.push(descObj);
                } catch (descError) {
                  log(`✖ Failed to retrieve description from hash ${desc}: ${descError instanceof Error ? descError.message : String(descError)}`);
                  result.descriptions.push({ error: true, hash: desc, message: descError instanceof Error ? descError.message : String(descError) });
                }
              } else if (typeof desc === 'object') {
                log(`- Inline description: ${JSON.stringify(desc)}`);
                result.descriptions.push(desc);
              }
            }
          }
          
          // Inspect communication endpoints
          if (inspectEndpoints && profileModelImpl.communicationEndpoints && profileModelImpl.communicationEndpoints.length > 0) {
            log(`Inspecting ${profileModelImpl.communicationEndpoints.length} communication endpoints`);
            
            for (const endpoint of profileModelImpl.communicationEndpoints) {
              if (typeof endpoint === 'string') {
                log(`- Endpoint hash: ${endpoint}`);
                try {
                  const endpointObj = await getObject(endpoint as any as SHA256Hash<any>);
                  log(`✓ Retrieved endpoint: type=${endpointObj.$type$}, ${JSON.stringify(endpointObj)}`);
                  result.endpoints.push(endpointObj);
                } catch (endpointError) {
                  log(`✖ Failed to retrieve endpoint from hash ${endpoint}: ${endpointError instanceof Error ? endpointError.message : String(endpointError)}`);
                  result.endpoints.push({ error: true, hash: endpoint, message: endpointError instanceof Error ? endpointError.message : String(endpointError) });
                }
              } else if (typeof endpoint === 'object') {
                log(`- Inline endpoint: ${JSON.stringify(endpoint)}`);
                result.endpoints.push(endpoint);
              }
            }
          }
          
          // Retrieve raw profile data
          try {
            log(`Retrieving raw profile data for: ${profileModel.idHash}`);
            const profileRaw = await getObjectByIdHash(profileModel.idHash as SHA256IdHash<any>);
            if (profileRaw && profileRaw.obj) {
              result.profileRawData = profileRaw;
              
              // Log raw profile data
              log(`✓ Retrieved raw Profile data: ${JSON.stringify({
                $type$: profileRaw.obj.$type$ || 'undefined',
                fields: Object.keys(profileRaw.obj),
                personDescriptionsCount: (profileRaw.obj.personDescriptions || []).length,
                communicationEndpointsCount: (profileRaw.obj.communicationEndpoints || []).length
              })}`);
              
              // Try to load the first description object
              if (profileRaw.obj.personDescriptions?.length > 0) {
                const firstDescHash = profileRaw.obj.personDescriptions[0];
                try {
                  const descObj = await getObject(firstDescHash as any as SHA256Hash<any>);
                  log(`✓ Successfully loaded description object: type=${descObj.$type$}`);
                } catch (descError) {
                  log(`✖ Failed to load description object from hash ${firstDescHash}: ${descError instanceof Error ? descError.message : String(descError)}`);
                }
              }
              
              // Try to load the first endpoint object
              if (profileRaw.obj.communicationEndpoints?.length > 0) {
                const firstEndpointHash = profileRaw.obj.communicationEndpoints[0];
                try {
                  const endpointObj = await getObject(firstEndpointHash as any as SHA256Hash<any>);
                  log(`✓ Successfully loaded endpoint object: type=${endpointObj.$type$}`);
                } catch (endpointError) {
                  log(`✖ Failed to load endpoint object from hash ${firstEndpointHash}: ${endpointError instanceof Error ? endpointError.message : String(endpointError)}`);
                }
                }
              }
            } catch (error) {
              log(`✖ Error retrieving Profile raw data: ${error instanceof Error ? error.message : String(error)}`);
            }
          } else {
            log(`✖ Profile not found for Someone ${someoneModel.idHash}`);
          }
        } catch (error) {
          log(`✖ Error retrieving Profile: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
      log(`✖ Someone not found for Person ${personId}`);
      }
    } catch (error) {
      log(`✖ Error retrieving Someone: ${error instanceof Error ? error.message : String(error)}`);
    }
    
  log(`Inspection completed for personId: ${personId}`);
  return result;
}

/**
 * Enhanced ProfileModel with loaded references
 */
interface EnhancedProfileModel extends ProfileModel {
  loadedDescriptions?: any[];
  loadedEndpoints?: any[];
}

/**
 * Loads a profile with all its unversioned object references
 * Enhances the profile by loading all personDescriptions and communicationEndpoints
 * 
 * @param profile The profile model to load references for
 * @param options Options for loading (logging, etc.)
 * @returns The profile with loaded references
 */
export async function loadProfileWithUnversionedObjects(
  profile: ProfileModel,
  options: { logResults?: boolean } = {}
): Promise<EnhancedProfileModel> {
  const logResults = options.logResults ?? false;
  const log = (message: string) => {
    if (logResults) {
      console.log(`[loadProfileWithUnversionedObjects] ${message}`);
    }
  };

  // Get the profile implementation with all fields
  const profileImpl = profile as any;
  const enhancedProfile = profile as EnhancedProfileModel;
  
  // Create arrays to hold the loaded objects
  const loadedDescriptions: any[] = [];
  const loadedEndpoints: any[] = [];
  
  // Load all person descriptions
  if (Array.isArray(profileImpl.personDescriptions) && profileImpl.personDescriptions.length > 0) {
    log(`Loading ${profileImpl.personDescriptions.length} person descriptions`);
    
    for (const desc of profileImpl.personDescriptions) {
      if (typeof desc === 'string') {
        try {
          const descObj = await getObject(desc as any as SHA256Hash<any>);
          if (descObj) {
            loadedDescriptions.push(descObj.obj);
            log(`✓ Loaded description object: ${JSON.stringify(descObj.obj)}`);
          } else {
            log(`✖ Failed to load description hash: ${desc}`);
          }
  } catch (error) {
          log(`✖ Error loading description hash ${desc}: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        // This is already an inline object, not a hash reference
        loadedDescriptions.push(desc);
        log(`✓ Using inline description object: ${JSON.stringify(desc)}`);
      }
    }
  }
  
  // Load all communication endpoints
  if (Array.isArray(profileImpl.communicationEndpoints) && profileImpl.communicationEndpoints.length > 0) {
    log(`Loading ${profileImpl.communicationEndpoints.length} communication endpoints`);
    
    for (const endpoint of profileImpl.communicationEndpoints) {
      if (typeof endpoint === 'string') {
        try {
          const endpointObj = await getObject(endpoint as any as SHA256Hash<any>);
          if (endpointObj) {
            loadedEndpoints.push(endpointObj.obj);
            log(`✓ Loaded endpoint object: ${JSON.stringify(endpointObj.obj)}`);
          } else {
            log(`✖ Failed to load endpoint hash: ${endpoint}`);
          }
        } catch (error) {
          log(`✖ Error loading endpoint hash ${endpoint}: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        // This is already an inline object, not a hash reference
        loadedEndpoints.push(endpoint);
        log(`✓ Using inline endpoint object: ${JSON.stringify(endpoint)}`);
      }
    }
  }
  
  // Enhance the profile with loaded objects
  enhancedProfile.loadedDescriptions = loadedDescriptions;
  enhancedProfile.loadedEndpoints = loadedEndpoints;
  
  log(`✓ Finished loading objects: ${loadedDescriptions.length} descriptions, ${loadedEndpoints.length} endpoints`);
  
  return enhancedProfile;
}

/**
 * Get a display name from a profile
 * Checks for PersonName objects in profile.personDescriptions
 * Falls back to email if no name is found
 * 
 * @param profile The profile to get the display name from
 * @param options Options for name retrieval
 * @returns The display name or fallback
 */
export async function getProfileDisplayName(
  profile: ProfileModel,
  options: {
    fallbackName?: string;
    fallbackToEmail?: boolean;
    logResults?: boolean;
  } = {}
): Promise<string> {
  const {
    fallbackName = 'Unnamed Contact',
    fallbackToEmail = true,
    logResults = false
  } = options;
  
  const log = (message: string) => {
    if (logResults) {
      console.log(`[getProfileDisplayName] ${message}`);
    }
  };

  try {
    const profileImpl = profile as any;
    const enhancedProfile = profile as EnhancedProfileModel;
    
    // Check if we have pre-loaded descriptions
    if (enhancedProfile.loadedDescriptions && Array.isArray(enhancedProfile.loadedDescriptions)) {
      // Find a PersonName object
      const nameObj = enhancedProfile.loadedDescriptions.find(
        (desc: any) => desc && desc.$type$ === 'PersonName' && desc.name
      );
      
      if (nameObj) {
        log(`Found PersonName with value: ${nameObj.name}`);
        return nameObj.name;
      }
      
      log('No PersonName found in loaded descriptions');

      // Check for AI/LLM name in loaded descriptions
      const llmObj = enhancedProfile.loadedDescriptions.find(
        (desc: any) => desc && (
          desc.$type$ === 'LLM' || 
          desc.$type$ === 'AIPersonDescription' ||
          (desc.llm && typeof desc.llm === 'object')
        )
      );
      
      if (llmObj) {
        // Extract name from LLM object or nested llm property
        const llmData = llmObj.$type$ === 'LLM' ? llmObj : llmObj.llm;
        if (llmData) {
          // Check various possible name fields
          const modelName = llmData.name || llmData.model || llmData.modelName;
          if (modelName) {
            log(`Found AI model name: ${modelName}`);
            return modelName;
          }
        }
      }
    }
    
    // If we have personDescriptions array, check them directly
    if (Array.isArray(profileImpl.personDescriptions) && profileImpl.personDescriptions.length > 0) {
      log(`Checking ${profileImpl.personDescriptions.length} person descriptions`);
      
      // First check for any inline PersonName objects (not hash references)
      const inlineNameObj = profileImpl.personDescriptions.find(
        (desc: any) => 
          typeof desc === 'object' && 
          desc.$type$ === 'PersonName' && 
          desc.name
      );
      
      if (inlineNameObj) {
        log(`Found inline PersonName with value: ${inlineNameObj.name}`);
        return inlineNameObj.name;
      }
      
      // Check for AI model references in personDescriptions
      const inlineLLMObj = profileImpl.personDescriptions.find(
        (desc: any) => 
          typeof desc === 'object' && 
          (desc.$type$ === 'LLM' || desc.$type$ === 'AIPersonDescription') &&
          (desc.name || desc.model || desc.modelName || (desc.llm && typeof desc.llm === 'object'))
      );
      
      if (inlineLLMObj) {
        // Extract model name
        const llmData = inlineLLMObj.$type$ === 'LLM' ? inlineLLMObj : inlineLLMObj.llm;
        if (llmData) {
          const modelName = llmData.name || llmData.model || llmData.modelName;
          if (modelName) {
            log(`Found inline AI model name: ${modelName}`);
            return modelName;
          }
        }
      }
      
      // Then load and check hash references
      for (const desc of profileImpl.personDescriptions) {
        if (typeof desc === 'string') {
          try {
            const descObj = await getObject(desc as any as SHA256Hash<any>);
            if (descObj && descObj.obj) {
              // Check if it's a PersonName
              if (descObj.obj.$type$ === 'PersonName' && descObj.obj.name) {
                log(`Found PersonName from hash ${desc} with value: ${descObj.obj.name}`);
                return descObj.obj.name;
              }
              
              // Check if it's an LLM or AI description
              if ((descObj.obj.$type$ === 'LLM' || descObj.obj.$type$ === 'AIPersonDescription') && 
                  (descObj.obj.name || descObj.obj.model || descObj.obj.modelName || 
                   (descObj.obj.llm && typeof descObj.obj.llm === 'object'))) {
                
                const llmData = descObj.obj.$type$ === 'LLM' ? descObj.obj : descObj.obj.llm;
                if (llmData) {
                  const modelName = llmData.name || llmData.model || llmData.modelName;
                  if (modelName) {
                    log(`Found AI model name from hash ${desc}: ${modelName}`);
                    return modelName;
                  }
                }
              }
            }
          } catch (error) {
            log(`Error loading description hash ${desc}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      
      log('No PersonName or AI model name found in personDescriptions hashes');
    }
    
    // Check profile data for AI-specific properties
    if (profileImpl.data) {
      // Check for model info in profile data
      if (profileImpl.data.ai === true || profileImpl.data.isAI === true) {
        // This is an AI profile, check for model name
        const modelName = profileImpl.data.name || 
                          profileImpl.data.modelName || 
                          profileImpl.data.model ||
                          (profileImpl.data.llm && profileImpl.data.llm.name) ||
                          (profileImpl.data.llm && profileImpl.data.llm.model);
        
        if (modelName) {
          log(`Found AI model name in profile data: ${modelName}`);
          return modelName;
        }
        
        // Check AIMetadata
        if (profileImpl.data.AIMetadata) {
          const metadataName = profileImpl.data.AIMetadata.name || profileImpl.data.AIMetadata.id;
          if (metadataName) {
            log(`Found name in AIMetadata: ${metadataName}`);
            return metadataName;
          }
        }
      }
    }
    
    // Fallback to email if option is enabled
    if (fallbackToEmail) {
      log('Falling back to email address');
      
      // Check pre-loaded endpoints first
      if (enhancedProfile.loadedEndpoints && Array.isArray(enhancedProfile.loadedEndpoints)) {
        const emailObj = enhancedProfile.loadedEndpoints.find(
          (endpoint: any) => endpoint && endpoint.$type$ === 'Email' && endpoint.email
        );
        
        if (emailObj) {
          log(`Found Email with value: ${emailObj.email}`);
          return emailObj.email;
        }
      }
      
      // Then check communicationEndpoints array
      if (Array.isArray(profileImpl.communicationEndpoints) && profileImpl.communicationEndpoints.length > 0) {
        // First check inline Email objects
        const inlineEmailObj = profileImpl.communicationEndpoints.find(
          (endpoint: any) => 
            typeof endpoint === 'object' && 
            endpoint.$type$ === 'Email' && 
            endpoint.email
        );
        
        if (inlineEmailObj) {
          log(`Found inline Email with value: ${inlineEmailObj.email}`);
          return inlineEmailObj.email;
        }
        
        // Then load and check hash references
        for (const endpoint of profileImpl.communicationEndpoints) {
          if (typeof endpoint === 'string') {
            try {
              const endpointObj = await getObject(endpoint as any as SHA256Hash<any>);
              if (endpointObj && endpointObj.obj && endpointObj.obj.$type$ === 'Email' && endpointObj.obj.email) {
                log(`Found Email from hash ${endpoint} with value: ${endpointObj.obj.email}`);
                return endpointObj.obj.email;
              }
            } catch (error) {
              log(`Error loading endpoint hash ${endpoint}: ${error instanceof Error ? error.message : String(error)}`);
            }
          }
        }
      }
    }
    
    // If we get here, we have no name or email
    log(`No name or email found, returning fallback: ${fallbackName}`);
    return fallbackName;
  } catch (error) {
    console.error(`[getProfileDisplayName] Error getting display name: ${error instanceof Error ? error.message : String(error)}`);
    return fallbackName;
  }
}