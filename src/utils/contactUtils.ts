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
 *    - Use createPerson or createPersonIfNotExist from one.models/lib/misc/person.js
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
import type { BLOB, Person } from '@refinio/one.core/lib/recipes.js';
import SomeoneModelDefault from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import type { LLM } from '../types/llm';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import { AppModel } from '@src/models/AppModel';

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
 * Creates a contact (either a regular person or an AI agent) with all necessary objects
 * in the correct sequence.
 * 
 * This is a consolidated function that handles both regular contacts and AI/LLM contacts.
 * The only difference is whether llmData is provided.
 * 
 * @param leuteModel The LeuteModel instance
 * @param options Configuration options for the contact
 * @param options.email Email for the contact (optional, will generate random if not provided)
 * @param options.displayName Display name for the contact (optional)
 * @param options.avatarUrl Avatar URL for the contact (optional)
 * @param options.llmData LLM data if this is an AI contact (optional)
 * @param appModel The AppModel instance (optional)
 * @returns Object containing the created personId, someoneId, and profileId. For AI contacts,
 *          the LLM is not directly referenced in the return value. Instead, LLM objects can be
 *          found by querying the LLM channel for objects where their personId matches the 
 *          returned personId.
 */
export async function createContact(
  leuteModel: LeuteModel,
  options: {
    email?: string;
    displayName?: string;
    avatarUrl?: string;
    llmData?: {
      name: string;
      type: string;
      provider: string;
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
  const isAI = !!options.llmData;
  const logPrefix = isAI ? 'createContact:AI' : 'createContact';
  
  console.log(`[${logPrefix}] Creating ${isAI ? 'AI' : 'regular'} contact`);
  
  // If it's an AI contact but no displayName provided, use the LLM name
  if (isAI && !options.displayName && options.llmData?.name) {
    options.displayName = options.llmData.name;
  }
  
  // Generate an appropriate email if not provided
  let email = options.email;
  if (!email) {
    if (isAI) {
      email = `ai-${options.llmData!.name.toLowerCase().replace(/\s+/g, '-')}@lama.ai`;
    } else if (options.displayName) {
      email = `${options.displayName.toLowerCase().replace(/\s+/g, '-')}@lama.contact`;
    } else {
      // Generate a random email if neither AI nor displayName
      const randomId = Math.random().toString(36).substring(2, 10);
      email = `contact-${randomId}@lama.contact`;
    }
  }
  
  // STEP 1: Create or find the Person
  console.log(`[${logPrefix}] Checking if Person with email ${email} already exists`);
  
  // Import necessary functions
  const { createPerson, createPersonIfNotExist } = await import('@refinio/one.models/lib/misc/person.js');
  
  let personId: SHA256IdHash<Person>;
  let personExisted = false;
  
  try {
    // Use createPersonIfNotExist to handle the case where a Person might already exist
    console.log(`[${logPrefix}] Calling createPersonIfNotExist for email ${email}`);
    const result = await createPersonIfNotExist(email);
    
    if (!result) {
      throw new Error('createPersonIfNotExist returned undefined result');
    }
    
    if (!result.personId) {
      throw new Error('createPersonIfNotExist returned result without personId');
    }
    
    personId = result.personId as SHA256IdHash<Person>;
    personExisted = 'exists' in result ? result.exists : false;
    
    console.log(`[${logPrefix}] ${personExisted ? 'Found existing' : 'Created new'} Person with ID: ${personId} and email: ${email}`);
  } catch (error) {
    console.error(`[${logPrefix}] Error in createPersonIfNotExist:`, error);
    
    // If there's an error, try a more direct approach to get the ID by email
    try {
      console.log(`[${logPrefix}] Falling back to getPersonIdByEmail for: ${email}`);
      personId = await getPersonIdByEmail(email);
      personExisted = true;
      console.log(`[${logPrefix}] Successfully got Person ID by email: ${personId}`);
    } catch (fallbackError) {
      console.error(`[${logPrefix}] Fallback also failed:`, fallbackError);
      throw new Error(`Failed to create or find Person with email ${email}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  if (personExisted) {
    console.log(`[${logPrefix}] Person already exists, checking if Someone also exists`);
    // Check if a Someone already exists for this Person
    const existingSomeone = await leuteModel.getSomeone(personId);
    if (existingSomeone) {
      console.log(`[${logPrefix}] Someone already exists for this Person: ${existingSomeone.idHash}`);
      // Get the main profile for the existing Someone
      try {
        const existingProfile = await existingSomeone.mainProfile();
        console.log(`[${logPrefix}] Found existing Profile: ${existingProfile.idHash}`);
        
        // Return the existing IDs
        return {
          personId,
          someoneId: existingSomeone.idHash,
          profileId: existingProfile.idHash,
        };
      } catch (profileError) {
        console.warn(`[${logPrefix}] Error getting main profile for existing Someone: ${profileError}`);
        // Continue with creating a new Profile and Someone
        console.log(`[${logPrefix}] Will create new Profile and Someone for existing Person`);
      }
    } else {
      console.log(`[${logPrefix}] No Someone exists for this Person yet, will create one`);
    }
  }
  
  // STEP 2: Create all the child objects that will go into the Profile
  const childObjects = [];
  
  // 2.1: Create PersonName if display name is provided
  if (options.displayName) {
    console.log(`[${logPrefix}] Creating PersonName object with name: ${options.displayName}`);
    const personName = {
      $type$: 'PersonName',
      name: options.displayName
    };
    childObjects.push(personName);
  }
  
  // 2.2: Create Email object
  console.log(`[${logPrefix}] Creating Email object with email: ${email}`);
  const emailObj = {
    $type$: 'Email',
    email: email
  };
  childObjects.push(emailObj);
  
  // 2.3: If it's an AI contact, create additional objects
  if (isAI && options.llmData) {
    // 2.3.1: Create OrganisationName for the provider
    console.log(`[${logPrefix}] Creating OrganisationName for provider: ${options.llmData.provider}`);
    const orgName = {
      $type$: 'OrganisationName',
      name: options.llmData.provider || 'LLM Provider'
    };
    childObjects.push(orgName);
    
    // 2.3.2: Create the LLM object
    console.log(`[${logPrefix}] Creating LLM object for: ${options.llmData.name}`);
    const currentTime = Date.now();
    const isoDate = new Date(currentTime).toISOString();
    
    const llmObject: LLM = {
      $type$: 'LLM',
      name: options.llmData.name,
      modelType: options.llmData.type as 'local' | 'cloud',
      provider: options.llmData.provider,
      filename: options.llmData.filename || `${options.llmData.name.toLowerCase().replace(/\s+/g, '-')}.gguf`,
      active: false,
      deleted: false,
      creator: 'user',
      created: currentTime,
      modified: currentTime,
      createdAt: isoDate,
      lastUsed: isoDate,
      usageCount: 0,
      size: 0,
      capabilities: ['chat', 'inference'],
      lastInitialized: currentTime,
      parameters: {
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4,
        ...(options.llmData.parameters || {})
      },
      personId: personId // Link the LLM to the Person
    };
    childObjects.push(llmObject);
  }
  
  // STEP 3: Persist all child objects to get their hashes
  console.log(`[${logPrefix}] Persisting child objects...`);
  const persistedChildObjects = await Promise.all(
    childObjects.map(async obj => {
      // Use storeVersionedObject for LLM and storeUnversionedObject for others
      if (obj.$type$ === 'LLM') {
        const result = await storeVersionedObject(obj);
        return { type: obj.$type$, hash: result.idHash, obj };
      } else {
        const result = await storeUnversionedObject(obj);
        return { type: obj.$type$, hash: result.hash, obj };
      }
    })
  );
  
  console.log(`[${logPrefix}] Child objects persisted`);
  
  // Extract hashes by type
  const personNameHash = persistedChildObjects.find(o => o.type === 'PersonName')?.hash;
  const personNameObject = persistedChildObjects.find(o => o.type === 'PersonName')?.obj;
  const emailHash = persistedChildObjects.find(o => o.type === 'Email')?.hash;
  const emailObject = persistedChildObjects.find(o => o.type === 'Email')?.obj;
  const orgNameHash = isAI ? persistedChildObjects.find(o => o.type === 'OrganisationName')?.hash : undefined;
  const orgNameObject = isAI ? persistedChildObjects.find(o => o.type === 'OrganisationName')?.obj : undefined;
  const llmHash = isAI ? persistedChildObjects.find(o => o.type === 'LLM')?.hash : undefined;
  const llmObject = isAI ? persistedChildObjects.find(o => o.type === 'LLM')?.obj : undefined;
  
  console.log(`[${logPrefix}] Child object hashes:`, {
    PersonName: personNameHash,
    Email: emailHash,
    OrganisationName: orgNameHash,
    LLM: llmHash
  });
  
  // Import the ProfileModel and SomeoneModel constructors
  const { default: ProfileModelConstructor } = await import('@refinio/one.models/lib/models/Leute/ProfileModel.js');
  const { default: SomeoneModelConstructor } = await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js');
  
  // Get the owner ID (current user)
  const ownerId = await leuteModel.myMainIdentity();
  
  // STEP 4: Create a Profile with references to the persisted child objects
  // @ts-ignore - We know this is correct despite TypeScript warnings
  const profile = await ProfileModelConstructor.constructWithNewProfile(
    personId,
    ownerId,
    'default'
  );
  
  console.log(`[${logPrefix}] Created Profile with ID: ${profile.idHash}`);
  
  // Initialize profile arrays and data
  profile.personDescriptions = [];
  profile.communicationEndpoints = [];
  profile.data = profile.data || {};
  
  // Add avatar URL if provided
  if (options.avatarUrl) {
    profile.data.avatarUrl = options.avatarUrl;
  }
  
  // Add LLM data to profile.data if it's an AI contact
  if (isAI && llmHash) {
    // Remove deprecated data.isAI flag - the connection is through LLM.personId
    profile.data.llm = {
      idHash: llmHash,
      name: options.llmData?.name || '',
      provider: options.llmData?.provider || '',
      type: options.llmData?.type || 'local'
    };
    
    // Make sure the LLM object has the correct personId reference (this is the critical relationship)
    console.log(`[${logPrefix}] Ensuring LLM object has correct personId reference: ${personId}`);
    if (llmObject && (llmObject as LLM).personId !== personId) {
      (llmObject as LLM).personId = personId;
      // Re-save the LLM object to ensure the personId link is persisted
      await storeVersionedObject(llmObject);
      console.log(`[${logPrefix}] Updated and saved LLM object with personId: ${personId}`);
    }
  }
  
  // CRITICAL FIX: Add references to the child objects with proper direct object references
  // This is essential for proper profile data to show in the UI
  if (personNameHash) {
    // ONLY add direct objects to profile.personDescriptions, never hashes
    // The ProfileModel.descriptionsOfType method only works with direct objects
    const nameObject = {
      $type$: 'PersonName',
      name: options.displayName || 'Unnamed Contact'
    };
    profile.personDescriptions.push(nameObject);
    console.log(`[${logPrefix}] Added fresh PersonName object directly to profile personDescriptions`);
  } else if (options.displayName) {
    // If we somehow don't have a hash but do have a display name, add it directly
    const nameObject = {
      $type$: 'PersonName',
      name: options.displayName
    };
    profile.personDescriptions.push(nameObject);
    console.log(`[${logPrefix}] Added PersonName object directly to profile personDescriptions (no hash case)`);
  }
  
  if (emailHash) {
    // For communicationEndpoints, we need to add the actual Email object
    // instead of just the hash because o2m-conv requires objects, not just hash references
    const emailObject = {
      $type$: 'Email',
      email: options.email || 'no-email@example.com'
    };
    profile.communicationEndpoints.push(emailObject);
    console.log(`[${logPrefix}] Added fresh Email object directly to profile communicationEndpoints`);
  } else if (options.email) {
    // If we somehow don't have a hash but do have an email, add it directly
    const emailObject = {
      $type$: 'Email',
      email: options.email
    };
    profile.communicationEndpoints.push(emailObject);
    console.log(`[${logPrefix}] Added Email object directly to profile communicationEndpoints (no hash case)`);
  }
  
  if (isAI) {
    if (orgNameHash) {
      // Always create a fresh org name object rather than using hash references
      const orgNameObject = {
        $type$: 'OrganisationName',
        name: options.llmData?.provider || 'AI Provider'
      };
      profile.personDescriptions.push(orgNameObject);
      console.log(`[${logPrefix}] Added fresh OrganisationName object directly to profile personDescriptions`);
    } else if (options.llmData && options.llmData.provider) {
      // If we somehow don't have a hash but do have provider info, add it directly
      const orgNameObject = {
        $type$: 'OrganisationName',
        name: options.llmData.provider || 'LLM Provider'
      };
      profile.personDescriptions.push(orgNameObject);
      console.log(`[${logPrefix}] Added OrganisationName object directly to profile personDescriptions (no hash case)`);
    }
  }
  
  // Ensure the profile has the correct $type$ field
  if (!(profile as any).$type$) {
    (profile as any).$type$ = 'Profile';
  }
  
  // Log what we're about to save for debugging
  console.log(`[${logPrefix}] Profile prepared for saving:`, {
    idHash: profile.idHash,
    $type$: (profile as any).$type$,
    personDescriptionsCount: profile.personDescriptions?.length || 0,
    communicationEndpointsCount: profile.communicationEndpoints?.length || 0,
    personDescriptionsTypes: profile.personDescriptions?.map(
      pd => typeof pd === 'string' ? 'hash' : (pd as any).$type$
    ),
    communicationEndpointsTypes: profile.communicationEndpoints?.map(
      ce => typeof ce === 'string' ? 'hash' : (ce as any).$type$
    ),
    dataFields: Object.keys(profile.data || {})
  });
  
  // Use the ProfileModel's saveAndLoad method instead of direct storage
  console.log(`[${logPrefix}] Saving profile using saveAndLoad()`);
  try {
    await profile.saveAndLoad();
    console.log(`[${logPrefix}] Profile saved successfully with ID: ${profile.idHash}`);
  } catch (error) {
    console.error(`[${logPrefix}] Error saving profile:`, error);
    console.error(`[${logPrefix}] Error details:`, JSON.stringify(error, null, 2));
    
    // Check specifically for o2m-conv errors
    if (error && (error as any).code === 'O2M-CONV') {
      console.error(`[${logPrefix}] Found o2m-conv error with object:`, (error as any).obj);
      
      // If the error is related to a hash in communicationEndpoints
      if (profile.communicationEndpoints && profile.communicationEndpoints.some(ce => typeof ce === 'string')) {
        console.error(`[${logPrefix}] The issue is likely in communicationEndpoints using hash reference instead of object`);
      }
    }
    
    // Rethrow for proper error handling up the chain
    throw error;
  }
  
  // STEP 5: Create a Someone object with the Person ID and Profile
  console.log(`[${logPrefix}] Creating Someone for Person: ${personId} with mainProfile: ${profile.idHash}`);
  
  // Create a Someone object for the Person with the Profile as mainProfile
  // @ts-expect-error - The type definitions don't match runtime behavior
  const someone = await SomeoneModelConstructor.constructWithNewSomeone(
    personId,
    profile.idHash
  );
  
  if (!someone) {
    throw new Error(`Failed to create Someone for Person: ${personId}`);
  }
  
  console.log(`[${logPrefix}] Created Someone with ID: ${someone.idHash}`);
  
  // Save the Someone object
  await someone.saveAndLoad();
  console.log(`[${logPrefix}] Saved Someone with mainProfile: ${profile.idHash}`);
  
  // STEP 6: Add the Someone to contacts
  console.log(`[${logPrefix}] Adding Someone to contacts: ${someone.idHash}`);
  
  // Get the actual Someone data object to access its ID
  // The Someone ID is needed for addSomeoneElse, not the Person ID
  const someoneData = (someone as any).pSomeone;
  const someoneIdHash = someoneData?.idHash || someone.idHash;
  
  // Explicitly save the LeuteModel to ensure the contact is persisted
  // Add the Someone ID to contacts using the Someone ID 
  // Use AppModel.addContact if available, otherwise log an error
  if (appModel) {
    await appModel.addContact(someoneIdHash);
    console.log(`[${logPrefix}] Added contact to contacts list using AppModel.addContact`);
  } else {
    console.error(`[${logPrefix}] Cannot add contact to contacts list - AppModel not provided. The contact was created but not added to contacts.`);
  }
  
  // STEP 7: Verify the Someone can be retrieved
  console.log(`[${logPrefix}] Verifying Someone retrieval...`);
  const retrievedSomeone = await leuteModel.getSomeone(personId);
  
  if (!retrievedSomeone) {
    const error = `Bug: Someone was created but cannot be retrieved with personId ${personId}`;
    console.error(`[${logPrefix}] ${error}`);
    throw new Error(error);
  }
  
  console.log(`[${logPrefix}] Successfully created contact: ${options.displayName || email} (${personId})`);
  
  // Return all the IDs for reference
  return {
    personId,
    someoneId: someone.idHash,
    profileId: profile.idHash
  };
}

/**
 * Diagnoses issues with contact creation
 * 
 * This function inspects the relationship between Person and Someone objects
 * to identify common issues in the Refinio ONE object relationships.
 * 
 * @param personId The Person ID to inspect
 * @param leuteModel The LeuteModel instance
 * @returns A diagnostic report about the Person-Someone relationship
 */
export async function diagnoseContactCreation(
  personId: SHA256IdHash<Person>,
  leuteModel: any // Using 'any' type to avoid TypeScript errors with different LeuteModel implementations
): Promise<{
  personExists: boolean;
  someoneExists: boolean;
  inContactsList: boolean;
  profileExists: boolean;
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const result = {
    personExists: false,
    someoneExists: false,
    inContactsList: false,
    profileExists: false,
    diagnostics
  };
  
  // Check if LeuteModel is available
  if (!leuteModel) {
    diagnostics.push('LeuteModel is not available');
    return result;
  }
  
  try {
    // Step 1: Check if Person exists
    diagnostics.push(`Starting diagnosis for Person ID: ${personId}`);
    
    // This isn't a reliable way to check if Person exists, but it's our best option
    result.personExists = true;
    diagnostics.push('Assuming Person exists (cannot directly verify)');
    
    // Step 2: Check if Someone exists for this Person
    const someone = await leuteModel.getSomeone(personId);
    result.someoneExists = !!someone;
    
    if (someone) {
      diagnostics.push(`Someone found with ID: ${someone.idHash}`);
      diagnostics.push(`Someone.personId: ${someone.personId}`);
      
      // Also check if someone's personId matches the expected personId
      if (someone.personId !== personId) {
        diagnostics.push(`WARNING: Mismatch between Someone.personId (${someone.personId}) and expected personId (${personId})`);
      }
      
      // Step 3: Check if Person has a Profile
      const profile = await someone.mainProfile();
      result.profileExists = !!profile;
      
      if (profile) {
        diagnostics.push(`Profile found with ID: ${profile.idHash}`);
        
        // Check for PersonName and Email
        const names = profile.descriptionsOfType ? profile.descriptionsOfType('PersonName') : [];
        diagnostics.push(`Found ${names.length} PersonName descriptions`);
        
        const emails = await profile.getCommunicationEndpointsWithType?.('Email') || [];
        diagnostics.push(`Found ${emails.length} Email endpoints`);
      } else {
        diagnostics.push('No Profile found for Someone');
      }
    } else {
      diagnostics.push(`No Someone found for Person ${personId}`);
    }
    
    // Step 4: Check if Person is in contacts list
    // Try different ways to get contacts depending on API
    let contacts: string[] = [];
    
    if (typeof leuteModel.getContacts === 'function') {
      contacts = await leuteModel.getContacts();
      diagnostics.push(`Retrieved ${contacts.length} contacts using getContacts()`);
    } else if (typeof leuteModel.others === 'function') {
      const others = await leuteModel.others();
      contacts = others.map((someone: any) => someone.personId);
      diagnostics.push(`Retrieved ${contacts.length} contacts using others()`);
    } else if (leuteModel.contacts && Array.isArray(leuteModel.contacts)) {
      contacts = leuteModel.contacts;
      diagnostics.push(`Retrieved ${contacts.length} contacts from contacts property`);
    } else if (leuteModel._contacts && Array.isArray(leuteModel._contacts)) {
      contacts = leuteModel._contacts;
      diagnostics.push(`Retrieved ${contacts.length} contacts from _contacts property`);
    }
    
    result.inContactsList = contacts.includes(personId);
    
    if (result.inContactsList) {
      diagnostics.push(`Person ${personId} is in contacts list`);
    } else {
      diagnostics.push(`Person ${personId} is NOT in contacts list`);
    }
    
    // Step 5: Try direct getSomeone instead of looking in contacts
    if (!result.someoneExists) {
      diagnostics.push('Attempting direct Someone creation check...');
      
      // This is a hack to check for Someone object in storage
      try {
        // Check if SomeoneModel constructor is available
        const SomeoneModelConstructor = (leuteModel.constructor as any).SomeoneModel;
        if (SomeoneModelConstructor && typeof SomeoneModelConstructor.getById === 'function') {
          const directSomeone = await SomeoneModelConstructor.getById(personId);
          if (directSomeone) {
            diagnostics.push(`Direct check found Someone with ID: ${directSomeone.idHash}`);
            diagnostics.push('This indicates Someone exists but isn\'t connected to contacts');
          } else {
            diagnostics.push('Direct check confirms Someone does not exist');
          }
        } else {
          diagnostics.push('SomeoneModel.getById not available for direct check');
        }
      } catch (error) {
        diagnostics.push(`Error during direct check: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    // Step 6: Summary
    if (result.personExists && result.someoneExists && result.profileExists && result.inContactsList) {
      diagnostics.push('SUCCESS: All relationships are correctly established');
    } else {
      diagnostics.push('ISSUE DETECTED: One or more relationships are missing');
      
      if (!result.someoneExists) {
        diagnostics.push('CRITICAL: Someone does not exist for this Person');
      }
      
      if (!result.profileExists) {
        diagnostics.push('ERROR: Profile missing for Someone');
      }
      
      if (!result.inContactsList) {
        diagnostics.push('ERROR: Person not in contacts list');
      }
    }
    
  } catch (error) {
    diagnostics.push(`Error during diagnosis: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      diagnostics.push(`Stack trace: ${error.stack}`);
    }
  }
  
  return result;
}

/**
 * Creates a Someone ID from a Person ID
 * @param personId The ID of the person
 * @returns A promise that resolves to the Someone ID
 */
async function createSomeoneIdFromPersonId(personId: string): Promise<string> {
  // In the actual implementation, this would use the proper hash function
  // For now, we'll use a simple prefix to simulate the ID creation
  return `someone-${personId}`;
}

/**
 * Creates a Profile ID from a Person ID
 * @param personId The ID of the person
 * @returns A promise that resolves to the Profile ID
 */
async function createProfileIdFromPersonId(personId: string): Promise<string> {
  // In the actual implementation, this would use the proper hash function
  // For now, we'll use a simple prefix to simulate the ID creation
  return `profile-${personId}`;
}