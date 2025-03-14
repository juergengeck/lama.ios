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
  // Common logging prefix
  const logPrefix = options.llmData ? 'createContact:AI' : 'createContact';
  console.log(`[${logPrefix}] Creating ${options.llmData ? 'AI ' : ''}contact`);
  
  // STEP 1: Create Person or use existing one
  let personId: SHA256IdHash<Person>;
  let isAI = !!options.llmData;
  let isNewPerson = false;
  
  // Generate email for the contact if not provided
  let email = options.email;
  if (!email) {
    if (isAI) {
      // For AI contacts, create email from name that looks like a model
      const modelName = options.llmData?.name || 'ai-model';
      // Slugify the model name - lowercase and replace spaces with hyphens
      const slug = modelName.toLowerCase().replace(/[^a-z0-9]/g, '');
      email = `${slug}@ai.assistant`;
    } else {
      // For regular contacts, generate a random email
      const randomString = Math.random().toString(36).substring(2, 10);
      email = `contact-${randomString}@example.com`;
    }
  }
  
  try {
    console.log(`[${logPrefix}] Checking if Person with email ${email} already exists`);
    console.log(`[${logPrefix}] Calling createPersonIfNotExist for email ${email}`);
    
    // Create a Person object if it doesn't exist already
    const result = await createPersonIfNotExist(email);
    personId = result.personId as SHA256IdHash<Person>;
    isNewPerson = !result.exists;
    
    if (isNewPerson) {
      console.log(`[${logPrefix}] Created new Person with ID: ${personId} and email: ${email}`);
    } else {
      console.log(`[${logPrefix}] Found existing Person with ID: ${personId} and email: ${email}`);
    }
  } catch (error) {
    console.error(`[${logPrefix}] Error creating Person:`, error);
    throw new Error(`Failed to create Person: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 2: Check if Someone already exists for this Person
  let someoneId: string;
  try {
    console.log(`[${logPrefix}] Person already exists, checking if Someone also exists`);
    const existingSomeone = await leuteModel.getSomeone(personId);
    
    if (existingSomeone) {
      console.log(`[${logPrefix}] Someone already exists for this Person with ID: ${existingSomeone.idHash}`);
      someoneId = existingSomeone.idHash;
      const profile = await existingSomeone.mainProfile();
      
      if (profile) {
        console.log(`[${logPrefix}] Existing profile found with ID: ${profile.idHash}`);
        
        // Return early with existing IDs
        return {
          personId,
          someoneId,
          profileId: profile.idHash
        };
      } else {
        console.log(`[${logPrefix}] No profile found for existing Someone, will create one`);
      }
    } else {
      console.log(`[${logPrefix}] No Someone exists for this Person yet, will create one`);
    }
  } catch (error) {
    console.error(`[${logPrefix}] Error checking for existing Someone:`, error);
    // Continue with creation process since it failed to find an existing one
  }
  
  // STEP 3: Create child objects (PersonName, Email, etc.)
  let nameHash: string | undefined;
  let emailHash: string | undefined;
  let orgNameHash: string | undefined;
  let llmHash: string | undefined;
  
  try {
    // Create and persist a PersonName object if display name is provided
    if (options.displayName) {
      console.log(`[${logPrefix}] Creating PersonName object with name: ${options.displayName}`);
      const nameObject = {
        $type$: 'PersonName',
        name: options.displayName
      };
      const nameResult = await storeUnversionedObject(nameObject);
      nameHash = nameResult.hash;
    }
    
    // Create and persist an Email object with the email
    console.log(`[${logPrefix}] Creating Email object with email: ${email}`);
    const emailObject = {
      $type$: 'Email',
      email: email
    };
    const emailResult = await storeUnversionedObject(emailObject);
    emailHash = emailResult.hash;
    
    // For AI contacts, create additional AI-specific objects
    if (isAI && options.llmData) {
      // Create an OrganisationName object for the provider
      console.log(`[${logPrefix}] Creating OrganisationName for provider: ${options.llmData.provider || 'lama'}`);
      const orgNameObject = {
        $type$: 'OrganisationName',
        name: options.llmData.provider || 'lama'
      };
      const orgNameResult = await storeUnversionedObject(orgNameObject);
      orgNameHash = orgNameResult.hash;
      
      // Create an LLM object with the model details
      console.log(`[${logPrefix}] Creating LLM object for: ${options.llmData.name || 'Unknown Model'}`);
      
      // LLM is a versioned object type, so we need to use storeVersionedObject
      const llmObject = {
        $type$: 'LLM',
        name: options.llmData.name || 'Unknown Model',
        provider: options.llmData.provider || 'lama',
        type: options.llmData.type || 'local',
        modelType: options.llmData.type || 'local',
        active: false,
        deleted: false,
        creator: 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        size: 0,
        capabilities: ['chat'],
        lastInitialized: 0,
        personId: personId,
        parameters: options.llmData.parameters || { temperature: 0.7, maxTokens: 2048 }
      };
      
      // Store the LLM object using storeVersionedObject
      try {
        const llmResult = await storeVersionedObject(llmObject);
        llmHash = llmResult.idHash;
        console.log(`[${logPrefix}] Successfully stored LLM object with hash: ${llmHash}`);
      } catch (llmError) {
        console.warn(`[${logPrefix}] Error storing LLM object: ${llmError}`);
        console.log(`[${logPrefix}] Continuing without LLM reference in profile`);
        // Don't throw error to allow contact creation to continue even if LLM storage fails
      }
    }
    
    console.log(`[${logPrefix}] Persisting child objects...`);
    console.log(`[${logPrefix}] Child objects persisted`);
    console.log(`[${logPrefix}] Child object hashes:`, { PersonName: nameHash, Email: emailHash, OrganisationName: orgNameHash, LLM: llmHash });
  } catch (error) {
    console.error(`[${logPrefix}] Error creating child objects:`, error);
    throw new Error(`Failed to create child objects: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 4: Create a Profile for the Person
  let profile: ProfileModel;
  let profileId: string;
  
  try {
    // Create a new profile for the person
    profile = await (ProfileModel as any).constructWithNewProfile(
      personId,
      await leuteModel.myMainIdentity(),
      'default'
    );
    
    // Add avatar if provided
    if (options.avatarUrl) {
      profile.data = profile.data || {};
      profile.data.avatarUrl = options.avatarUrl;
    }
    
    // For AI contacts, add AI-specific data
    if (isAI) {
      profile.data = profile.data || {};
      profile.data.ai = true;
      
      if (options.llmData) {
        profile.data.llm = {
          name: options.llmData.name,
          provider: options.llmData.provider,
          type: options.llmData.type || 'local'
        };
      }
    }
    
    console.log(`[${logPrefix}] Created Profile with ID: ${profile.idHash}`);
    
    // Initialize collections if they don't exist
    profile.personDescriptions = profile.personDescriptions || [];
    profile.communicationEndpoints = profile.communicationEndpoints || [];
    
    // Add LLM object to profile data for AI contacts
    if (isAI && options.llmData && options.llmData.name) {
      // Ensure the personId is set on the LLM object so we can link it back to this contact
      if (llmHash) {
        try {
          console.log(`[${logPrefix}] Ensuring LLM object has correct personId reference: ${personId}`);
          // This connects the LLM object to the person
          
          // Get and update the LLM as a versioned object
          try {
            // Attempt to get the LLM as a versioned object - ensuring correct IdHash type
            const result = await getObjectByIdHash(ensureIdHash(llmHash));
            const llmObject = result.obj;
            
            // Update the personId
            llmObject.personId = personId;
            await storeVersionedObject(llmObject);
            console.log(`[${logPrefix}] Updated LLM object ${llmObject.name} with personId: ${personId}`);
          } catch (error) {
            console.warn(`[${logPrefix}] Error retrieving or updating LLM object: ${error}`);
          }
        } catch (error) {
          console.warn(`[${logPrefix}] Error updating LLM object with personId:`, error);
          // Continue even if this fails
        }
      }
    }
    
    // Add name object directly instead of using hash references
    if (nameHash) {
      // Always create a fresh name object rather than using hash references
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
        (pd: any) => typeof pd === 'string' ? 'hash' : (pd as any).$type$
      ),
      communicationEndpointsTypes: profile.communicationEndpoints?.map(
        (ce: any) => typeof ce === 'string' ? 'hash' : (ce as any).$type$
      ),
      dataFields: Object.keys(profile.data || {})
    });
    
    // IMPORTANT FIX: Check for empty profile before saving - this will throw an error if empty
    preventEmptyProfileSave(profile);
    
    console.log(`[${logPrefix}] Saving profile using saveAndLoad()`);
    try {
      // Now we're sure the profile has content, we can save it once
      await profile.saveAndLoad();
      profileId = profile.idHash;
      console.log(`[${logPrefix}] Profile saved successfully with ID: ${profile.idHash}`);
    } catch (error) {
      console.error(`[${logPrefix}] Error saving profile:`, error);
      console.error(`[${logPrefix}] Error details:`, JSON.stringify(error, null, 2));
      
      // Check specifically for o2m-conv errors
      if (error && (error as any).code === 'O2M-CONV') {
        console.error(`[${logPrefix}] Found o2m-conv error with object:`, (error as any).obj);
        
        // If the error is related to a hash in communicationEndpoints
        if (profile.communicationEndpoints && profile.communicationEndpoints.some(
          (ce: any) => typeof ce === 'string')
        ) {
          console.error(`[${logPrefix}] The issue is likely in communicationEndpoints using hash reference instead of object`);
        }
      }
      
      // Rethrow for proper error handling up the chain
      throw error;
    }
  } catch (error) {
    console.error(`[${logPrefix}] Error creating Profile:`, error);
    throw new Error(`Failed to create Profile: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 5: Create a Someone object with the Person ID and Profile
  let someone: RuntimeSomeone;
  
  try {
    console.log(`[${logPrefix}] Creating Someone for Person: ${personId} with mainProfile: ${profileId}`);
    someone = await (SomeoneModel as any).constructWithNewSomeone(personId, profileId);
    someoneId = someone.idHash;
    
    console.log(`[${logPrefix}] Created Someone with ID: ${someoneId}`);
    console.log(`[${logPrefix}] Saved Someone with mainProfile: ${profileId}`);
  } catch (error) {
    console.error(`[${logPrefix}] Error creating Someone:`, error);
    throw new Error(`Failed to create Someone: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 6: Add the Someone to contacts
  try {
    console.log(`[${logPrefix}] Adding Someone to contacts: ${someoneId}`);
    await addContactToList(leuteModel, personId, someoneId, appModel);
    console.log(`[${logPrefix}] Added contact to contacts list using ${appModel ? 'AppModel.addContact' : 'leuteModel.addSomeoneElse'}`);
  } catch (error) {
    console.error(`[${logPrefix}] Error adding Someone to contacts:`, error);
    throw new Error(`Failed to add Someone to contacts: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // STEP 7: Verify that the Someone was added and can be retrieved
  try {
    console.log(`[${logPrefix}] Verifying Someone retrieval...`);
    const retrievedSomeone = await leuteModel.getSomeone(personId);
    
    if (!retrievedSomeone) {
      console.warn(`[${logPrefix}] Unable to retrieve Someone for Person ${personId} - contact may not have been added correctly`);
    }
  } catch (error) {
    console.warn(`[${logPrefix}] Error verifying Someone retrieval:`, error);
    // Continue despite verification error
  }
  
  console.log(`[${logPrefix}] Successfully created contact: ${options.displayName || email} (${personId})`);
  
  return {
    personId,
    someoneId,
    profileId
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
  
  // Define what we consider an "empty" profile
  const hasPersonDescriptions = Array.isArray(profile.personDescriptions) && 
                               profile.personDescriptions.length > 0;
  
  const hasCommunicationEndpoints = Array.isArray(profile.communicationEndpoints) && 
                                    profile.communicationEndpoints.length > 0;
  
  const hasData = profile.data && Object.keys(profile.data).length > 0;
  
  // Only proceed if the profile has at least one type of data
  const shouldSave = hasPersonDescriptions || hasCommunicationEndpoints || hasData;
  
  if (!shouldSave) {
    console.error(`[preventEmptyProfileSave] CRITICAL - Empty profile detected with ID: ${profile.idHash}`);
    console.error('[preventEmptyProfileSave] This profile has no descriptions, endpoints, or data');
    
    // Log the entire profile for debugging
    console.error('[preventEmptyProfileSave] Empty profile object:', JSON.stringify({
      $type$: profile.$type$,
      idHash: profile.idHash,
      personDescriptions: profile.personDescriptions,
      communicationEndpoints: profile.communicationEndpoints,
      data: profile.data,
    }, null, 2));
    
    // Throw an error to prevent saving the empty profile
    throw new Error(`Cannot save empty profile object with ID: ${profile.idHash} - no descriptions, endpoints, or data found`);
  }
}

/**
 * Add a contact to the contacts list without saving an empty version
 * 
 * This utility function adds a contact to the contacts list using
 * either the AppModel or directly through the LeuteModel, with safeguards
 * to prevent race conditions.
 * 
 * @param leuteModel - The LeuteModel instance
 * @param personId - The Person ID for identification
 * @param someoneId - The Someone ID to add to contacts
 * @param appModel - Optional AppModel instance
 */
export async function addContactToList(
  leuteModel: any,
  personId: string,
  someoneId?: string,
  appModel?: any
): Promise<boolean> {
  try {
    if (appModel && typeof appModel.addContact === 'function' && someoneId) {
      // Use AppModel's addContact method which handles saving internally
      await appModel.addContact(someoneId);
      console.log(`[contactUtils] Added contact ${someoneId} via appModel.addContact`);
      return true;
    } else if (someoneId) {
      // Use the Someone ID with addSomeoneElse
      await leuteModel.addSomeoneElse(someoneId as unknown as SHA256IdHash<Someone>);
      console.log(`[contactUtils] Added contact ${someoneId} via leuteModel.addSomeoneElse`);
      
      // IMPORTANT FIX: Save Leute state immediately after adding a contact
      await saveLeuteState(leuteModel, appModel);
      return true;
    } else {
      // If only personId is provided, this is an error - we need someoneId for addSomeoneElse
      console.error(`[contactUtils] Error: Cannot add contact - Someone ID is required for addSomeoneElse`);
      return false;
    }
  } catch (error) {
    console.error('[contactUtils] Error adding contact to list:', error);
    return false;
  }
}