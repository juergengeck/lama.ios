/**
 * Identity Utilities
 * 
 * Provides functions for managing identities and profiles in the system.
 * Uses one.models LeuteModel for core functionality.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person, BLOB } from '@refinio/one.core/lib/recipes.js';
import type { PersonName, ProfileImage } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import { doesPersonExistByEmail } from '@refinio/one.models/lib/misc/person.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel';

// ######## Core identity operations ########

/**
 * Calculate the identity hash for a person with given email
 * This uses content addressing to ensure the same email always gets the same hash
 * 
 * @param email The email address
 * @returns The SHA256 hash for this identity
 */
export async function calculatePersonIdHash(email: string): Promise<SHA256IdHash<Person>> {
    console.log('[identity] Calculating person ID hash for email:', email);
    const person: Person = {
        $type$: 'Person',
        email: email.toLowerCase()
    };
    const hash = await calculateIdHashOfObj(person);
    console.log('[identity] Calculated hash:', hash);
    return hash;
}

/**
 * Find someone by their email address
 * 
 * @param leuteModel The LeuteModel instance to use
 * @param email The email to search for (case-insensitive)
 * @returns The Someone's identity hash if found, undefined otherwise
 */
export async function findSomeoneByEmail(
    leuteModel: LeuteModel,
    email: string
): Promise<SHA256IdHash<Person> | undefined> {
    console.log('[identity] Starting search for someone with email:', email);
    const normalizedEmail = email.toLowerCase();
    
    // First, calculate what the ID should be based on content addressing
    const expectedId = await calculateIdHashOfObj({
        $type$: 'Person',
        email: normalizedEmail
    }) as SHA256IdHash<Person>;
    console.log('[identity] Expected ID based on email:', expectedId);
    
    // Check if this identity exists in the system
    try {
        console.log('[identity] Attempting to get person by ID:', expectedId);
        const person = await getObjectByIdHash(expectedId, 'Person');
        if (person) {
            console.log('[identity] Found person directly by ID:', person.obj);
            return expectedId;
        }
    } catch (e) {
        console.log('[identity] Person not found by direct ID, continuing with search. Error:', e);
    }

    // If not found by direct ID, search through contacts as fallback
    console.log('[identity] Starting fallback search through contacts');
    const others = await leuteModel.others();
    console.log('[identity] Found', others.length, 'contacts to search through');
    
    for (const someone of others) {
        console.log('[identity] Checking someone:', someone.idHash);
        const identities = someone.identities();
        console.log('[identity] Found identities for someone:', identities.length);
        for (const identity of identities) {
            console.log('[identity] Checking identity:', identity);
            try {
                const person = await getObjectByIdHash(identity, 'Person');
                console.log('[identity] Found person for identity:', person?.obj);
                if (person?.obj.email === normalizedEmail) {
                    console.log('[identity] Found matching person in contacts');
                    return identity;
                }
            } catch (e) {
                console.log('[identity] Error getting person for identity:', identity, e);
            }
        }
    }
    
    console.log('[identity] No matching someone found for email:', email);
    return undefined;
}

/**
 * Create a new identity with profile
 * 
 * @param leuteModel The LeuteModel instance to use
 * @param name Display name for the identity
 * @param email Optional email for the identity
 * @param imageHash Optional profile image hash
 * @returns The Person ID hash of the created identity
 */
export async function createIdentityWithProfile(
    leuteModel: LeuteModel,
    name: string,
    email?: string,
    imageHash?: SHA256Hash<BLOB>
): Promise<SHA256IdHash<Person>> {
    console.log('[identity] Starting identity creation with:', { name, email });
    
    if (!email) {
        console.error('[identity] Email is required for identity creation');
        throw new Error('Email is required for identity creation');
    }

    try {
        // Create Someone with shallow identity (this handles Person creation atomically)
        console.log('[identity] Creating Someone with shallow identity for:', email);
        const someoneId = await leuteModel.createSomeoneWithShallowIdentity(email);
        console.log('[identity] Created Someone:', someoneId);
        
        const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
        if (!someone) {
            throw new Error('Failed to construct Someone model');
        }
        console.log('[identity] Constructed Someone model:', someone.idHash);
        
        const personId = await someone.mainIdentity();
        console.log('[identity] Got main identity:', personId);
        
        // Create profile for the person
        console.log('[identity] Creating profile for person:', personId);
        const profile = await leuteModel.createProfileForPerson(personId, personId);
        console.log('[identity] Created profile:', profile.idHash);
        
        // Add name to person descriptions
        console.log('[identity] Adding name to profile:', name);
        profile.personDescriptions = [{
            $type$: 'PersonName',
            name: name
        } as PersonName];
        
        if (imageHash) {
            console.log('[identity] Adding profile image:', imageHash);
            profile.personDescriptions.push({
                $type$: 'ProfileImage',
                image: imageHash
            } as ProfileImage);
        }
        
        console.log('[identity] Saving profile');
        await profile.saveAndLoad();
        
        // Set status
        console.log('[identity] Setting status for:', name);
        await profile.setStatus(name, 'lama.identity');
        await profile.saveAndLoad();
        
        // Add to contacts
        console.log('[identity] Adding to contacts:', someoneId);
        await leuteModel.addSomeoneElse(someoneId);
        
        console.log('[identity] Successfully created identity:', personId);
        return personId;
    } catch (error) {
        console.error('[identity] Error creating identity:', error);
        throw error;
    }
}

/**
 * Creates or retrieves someone with a profile name and email
 * 
 * Uses one.models LeuteModel's built-in functionality to:
 * 1. Create or get someone with identity
 * 2. Update their profile with the given name
 * 
 * @param leuteModel The LeuteModel instance to use
 * @param name Display name for the identity
 * @param email Email for the identity
 * @returns The Person ID hash of the created/retrieved identity
 */
export async function createSomeoneWithDescription(
    leuteModel: LeuteModel,
    name: string,
    email: string
): Promise<SHA256IdHash<Person>> {
    const normalizedEmail = email.toLowerCase();
    console.log('[identity] Starting createSomeoneWithDescription:', { name, email });

    // First check if person exists by email
    const personId = await calculateIdHashOfObj({
        $type$: 'Person',
        email: normalizedEmail
    }) as SHA256IdHash<Person>;

    try {
        // Try to get existing Someone by creating a shallow identity first
        const someoneId = await leuteModel.createSomeoneWithShallowIdentity(normalizedEmail);
        await leuteModel.addSomeoneElse(someoneId);
        const existingSomeone = await SomeoneModel.constructFromLatestVersion(someoneId);
        
        if (existingSomeone) {
            console.log('[identity] Found existing Someone for email:', email);
            try {
                // Update profile name if needed
                const profile = await existingSomeone.mainProfile();
                if (!profile) {
                    throw new Error('Failed to get profile for existing Someone');
                }
                await profile.setStatus(name, 'identity');
                await profile.saveAndLoad();
                
                // Get the person ID
                const existingPersonId = await existingSomeone.mainIdentity();
                return existingPersonId;
            } catch (profileError) {
                console.error('[identity] Error updating profile, will recreate:', profileError);
                // Continue to creation flow if profile update fails
            }
        }
    } catch (someoneError) {
        console.log('[identity] No existing Someone found:', someoneError);
        // Continue to creation flow
    }

    // Create new Someone with identity
    console.log('[identity] Creating new Someone for email:', email);
    try {
        // Create Someone with shallow identity and add to contacts
        const someoneId = await leuteModel.createSomeoneWithShallowIdentity(normalizedEmail);
        await leuteModel.addSomeoneElse(someoneId);
        
        // Get the Someone model using constructFromLatestVersion
        const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
        if (!someone) {
            throw new Error('Failed to get Someone model after creation');
        }

        // Get the person ID
        const newPersonId = await someone.mainIdentity();

        // Get profile and update it
        const profile = await someone.mainProfile();
        if (!profile) {
            throw new Error('Failed to get profile after Someone creation');
        }
        await profile.setStatus(name, 'identity');
        await profile.saveAndLoad();

        console.log('[identity] Created new Someone with personId:', newPersonId);
        return newPersonId;
    } catch (error) {
        // If person exists but Someone creation failed, try one more time to get existing
        if (error instanceof Error && error.message.includes('Person already exists')) {
            console.log('[identity] Person exists, retrying to get Someone');
            const someoneId = await leuteModel.createSomeoneWithShallowIdentity(normalizedEmail);
            await leuteModel.addSomeoneElse(someoneId);
            const existingSomeone = await SomeoneModel.constructFromLatestVersion(someoneId);
            if (!existingSomeone) {
                throw new Error('Failed to get Someone model after person exists error');
            }
            const profile = await existingSomeone.mainProfile();
            if (!profile) {
                throw new Error('Failed to get profile after Someone retrieval');
            }
            await profile.setStatus(name, 'identity');
            await profile.saveAndLoad();
            
            // Get the person ID
            const existingPersonId = await existingSomeone.mainIdentity();
            return existingPersonId;
        }
        console.error('[identity] Error creating Someone:', error);
        throw error;
    }
}

export default {
    findSomeoneByEmail,
    createIdentityWithProfile,
    createSomeoneWithDescription,
    calculatePersonIdHash
};