/**
 * AI Contact Utilities
 * 
 * Helper functions for managing AI contacts following one.leute patterns.
 * These utilities ensure proper creation and detection of AI contacts
 * while maintaining compatibility with one.leute's contact management system.
 */

import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { LLM } from '../types/llm';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

/**
 * Check if a profile belongs to an AI contact
 * 
 * @param profile - The profile to check
 * @returns True if the profile belongs to an AI contact
 */
export function isAIProfile(profile: Profile | ProfileModel): boolean {
  // Required checks - fail fast with clear error
  if (!profile) {
    console.error('[aiContactUtils] isAIProfile called with invalid profile');
    return false;
  }
  
  // Primary check: Look for OrganisationName with AI marker
  let organizationNames: any[] = [];
  
  // Use descriptionsOfType if available
  if ('descriptionsOfType' in profile && typeof profile.descriptionsOfType === 'function') {
    organizationNames = profile.descriptionsOfType('OrganisationName') || [];
    
    // Check if any organization name indicates this is an AI
    const hasAIOrg = organizationNames.some((org: any) => 
      org && org.name && (org.name.includes('AI Model') || org.name.includes('AI Assistant'))
    );
    
    if (hasAIOrg) return true;
  }
  
  // Fallback: Manual check of personDescriptions
  if (profile.personDescriptions) {
    const hasAIOrg = profile.personDescriptions.some((desc: any) =>
      desc && desc.$type$ === 'OrganisationName' && 
      desc.name && (desc.name.includes('AI Model') || desc.name.includes('AI Assistant'))
    );
    
    if (hasAIOrg) return true;
  }
  
  // Secondary check: Avatar URL as identifier
  if (profile.data && profile.data.avatarUrl && profile.data.avatarUrl.startsWith('ai-avatar-')) {
    return true;
  }
  
  return false;
}

/**
 * Format an email address for an AI model
 * Uses standardized format: modelName@provider.local
 * Where provider is "llama" for local models or the API provider for cloud models
 * 
 * @param modelName - Name of the model
 * @param modelType - Type of model (local or cloud)
 * @param provider - Optional provider name for cloud models
 * @returns Formatted email address
 */
export function formatAIEmail(modelName: string, modelType: 'local' | 'cloud', provider?: string): string {
  // Slugify the model name (lowercase, replace spaces with hyphens)
  const slugName = modelName.toLowerCase().replace(/\s+/g, '-');
  
  // Determine the domain based on model type
  const domain = modelType === 'local' ? 'llama.local' : `${provider || 'cloud'}.local`;
  
  return `${slugName}@${domain}`;
}

/**
 * Create a new Person object if it doesn't already exist
 * 
 * @param email - Email to use for the person
 * @returns Object with personId (properly typed SHA256IdHash<Person>) and exists flag
 */
export async function createPersonIfNotExist(email: string): Promise<{ personId: SHA256IdHash<Person>; exists: boolean }> {
  try {
    // Create a valid Person object with just the required fields
    const personObj: Person = {
      $type$: 'Person',
      email
    };
    
    try {
      // First try to store the person
      const result = await storeVersionedObject(personObj);
      // Ensure the proper type
      const typedPersonId = ensureIdHash<Person>(result.idHash);
      return {
        personId: typedPersonId,
        exists: false // This is a new Person
      };
    } catch (error: any) {
      // Check if this is a "Person already exists" error
      if (error?.message?.includes('already exists')) {
        console.log(`Person with email ${email} already exists, using calculated ID`);
        // Calculate what the ID would be if this person already exists
        const expectedId = calculateIdHashOfObj(personObj).toString();
        // Ensure the proper type
        const typedPersonId = ensureIdHash<Person>(expectedId);
        return {
          personId: typedPersonId,
          exists: true // This Person already existed
        };
      }
      
      // For other errors, rethrow
      throw error;
    }
  } catch (error) {
    console.error(`Error in createPersonIfNotExist:`, error);
    throw new Error(`Failed to create or retrieve Person: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Create an AI Person object
 * 
 * @param id - Unique identifier for the AI
 * @returns A properly formatted Person object with SHA256IdHash
 */
export async function createAIPerson(id: string): Promise<SHA256IdHash<Person>> {
  // Create a minimal, valid Person object following one.leute patterns
  const aiPerson: Person = {
    $type$: 'Person',
    email: `ai-${id}@lama.ai` // email is required for a valid Person
  };
  
  // Store the object and get the hash
  // Person is a versioned object type, so we must use storeVersionedObject
  const result = await storeVersionedObject(aiPerson);
  
  // Return the properly typed idHash
  return ensureIdHash<Person>(result.idHash);
}

/**
 * Add AI properties to a profile
 * 
 * @param profile - The profile to modify
 * @param displayName - The AI's display name
 * @param modelInfo - AI model information
 */
export function addAIPropertiesToProfile(
  profile: ProfileModel,
  displayName: string,
  modelInfo: LLM
): void {
  // Add name descriptor
  const nameDesc = {
    $type$: 'PersonName',
    name: displayName
  };
  profile.personDescriptions.push(nameDesc);
  
  // Add organization descriptor to identify as AI
  const orgDesc = {
    $type$: 'OrganisationName',
    name: `AI Model: ${modelInfo.name || 'Unknown'}`
  };
  profile.personDescriptions.push(orgDesc);
  
  // Set avatar URL if available
  if (modelInfo.modelType) {
    profile.data = profile.data || {};
    profile.data.avatarUrl = `ai-avatar-${modelInfo.modelType}`;
  }
}

/**
 * Get AI model information for a specific model ID
 */
export async function getAIContactByModelId(
  leuteModel: LeuteModel,
  modelId: string
): Promise<SomeoneModel | undefined> {
  try {
    // Get all AI contacts
    const contacts = await leuteModel.others();
    if (!contacts || contacts.length === 0) return undefined;
    
    // For each contact, check if it's an AI and matches the model ID
    for (const contact of contacts) {
      try {
        // Get the profile
        const profile = await contact.mainProfile();
        if (!profile) continue;
        
        // Check if this is an AI profile
        if (!isAIProfile(profile)) continue;
        
        // Get organization names to find model info
        const orgNames = profile.descriptionsOfType ? 
          profile.descriptionsOfType('OrganisationName') : [];
          
        // Check if any organization name matches our model ID
        const matchesModelId = orgNames.some((org: any) => 
          org.name?.includes(modelId)
        );
        
        if (matchesModelId) return contact;
      } catch (e) {
        // Skip this contact if there's an error
        continue;
      }
    }
    
    return undefined;
  } catch (error) {
    console.error('[aiContactUtils] Error finding AI contact by model ID:', error);
    return undefined;
  }
}

/**
 * Get the display name for an AI contact
 */
export function getAIDisplayName(profile: ProfileModel): string {
  if (!profile) {
    console.error('[aiContactUtils] getAIDisplayName called with invalid profile');
    return 'AI Assistant';
  }
  
  // Try to get name from PersonName
  if (profile.descriptionsOfType && typeof profile.descriptionsOfType === 'function') {
    const names = profile.descriptionsOfType('PersonName');
    
    if (names && names.length > 0 && names[0] && names[0].name) {
      return names[0].name;
    }
    
    // Try to get name from OrganisationName
    const orgs = profile.descriptionsOfType('OrganisationName');
    
    for (const org of orgs) {
      if (org && org.name && org.name.startsWith('AI Model: ')) {
        return org.name.replace('AI Model: ', '');
      }
    }
  }
  
  // Fallback to displayName or a default
  return profile.displayName || 'AI Assistant';
}

/**
 * Extract model information from a profile
 */
export function extractModelInfoFromProfile(profile: ProfileModel): Partial<LLM> {
  const result: Partial<LLM> = {};
  
  try {
    // Try to get model name from organization name
    const orgNames = profile.descriptionsOfType ? 
      profile.descriptionsOfType('OrganisationName') : [];
      
    for (const org of orgNames) {
      if (org.name && org.name.startsWith('AI Model: ')) {
        const modelName = org.name.replace('AI Model: ', '');
        if (modelName && modelName !== 'Unknown') {
          result.name = modelName;
          break;
        }
      }
    }
    
    // If name is missing, use profile's display name
    if (!result.name && profile.displayName) {
      result.name = profile.displayName;
    }
    
    // Try to determine model type from avatar URL
    if (profile.data && profile.data.avatarUrl) {
      const avatarUrl = profile.data.avatarUrl;
      if (typeof avatarUrl === 'string' && avatarUrl.startsWith('ai-avatar-')) {
        result.modelType = avatarUrl.replace('ai-avatar-', '') as 'local' | 'cloud';
      }
    }
    
    return result;
  } catch (error) {
    console.error('[aiContactUtils] Error extracting model info from profile:', error);
    return {};
  }
} 