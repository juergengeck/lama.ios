/**
 * Identity Utilities
 * 
 * Provides functions for managing identities and profiles in the system.
 * Uses one.core utilities for object manipulation and type checking.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person, BLOB } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { PersonName, ProfileImage } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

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
    const expectedId = await calculatePersonIdHash(normalizedEmail);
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
 * Creates or retrieves someone with a profile name and optional email/image
 * 
 * This is a high-level helper that:
 * 1. Checks if someone with the given email already exists
 * 2. If exists, returns that identity
 * 3. If not, creates a new Someone with shallow identity
 * 4. Sets up the profile with name and optional image
 * 5. Adds to contacts
 * 
 * Content addressing ensures that identical identities return the same hash.
 * 
 * @param leuteModel The LeuteModel instance to use
 * @param name Display name for the identity
 * @param email Optional email for the identity
 * @param imageHash Optional profile image hash
 * @returns The Person ID hash of the created/retrieved identity
 */
export async function createSomeoneWithDescription(
    leuteModel: LeuteModel,
    name: string,
    email?: string,
    imageHash?: SHA256Hash<BLOB>
): Promise<SHA256IdHash<Person>> {
    console.log('[identity] Starting createSomeoneWithDescription:', { name, email });
    
    if (!email) {
        console.error('[identity] Email is required for identity creation');
        throw new Error('Email is required for identity creation');
    }

    const normalizedEmail = email.toLowerCase();
    console.log('[identity] Normalized email:', normalizedEmail);
    
    const expectedId = await calculatePersonIdHash(normalizedEmail);
    console.log('[identity] Expected ID:', expectedId);

    try {
        // First try to find existing identity
        console.log('[identity] Searching for existing identity');
        const existingId = await findSomeoneByEmail(leuteModel, email);
        if (existingId) {
            console.log('[identity] Found existing identity:', existingId);
            // Get the Someone for this identity
            const someone = await leuteModel.getSomeone(existingId);
            if (someone) {
                console.log('[identity] Found Someone for existing identity:', someone.idHash);
                // Add to contacts if not already there
                try {
                    console.log('[identity] Adding to contacts');
                    await leuteModel.addSomeoneElse(someone.idHash);
                    console.log('[identity] Added to contacts successfully');
                } catch (e) {
                    console.log('[identity] Already in contacts or error:', e);
                }
            } else {
                console.log('[identity] No Someone found for existing identity');
            }
            return existingId;
        }

        // No existing Someone found, create new identity
        console.log('[identity] No existing identity found, creating new one');
        const personId = await createIdentityWithProfile(leuteModel, name, email, imageHash);
        console.log('[identity] Created new identity:', personId);
        return personId;
    } catch (error) {
        console.error('[identity] Error in createSomeoneWithDescription:', error);
        throw error;
    }
}

export default {
    findSomeoneByEmail,
    createIdentityWithProfile,
    createSomeoneWithDescription,
    calculatePersonIdHash
};