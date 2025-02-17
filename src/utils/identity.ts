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
    const person: Person = {
        $type$: 'Person',
        email: email.toLowerCase()
    };
    return calculateIdHashOfObj(person);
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
    const normalizedEmail = email.toLowerCase();
    
    // First, calculate what the ID should be based on content addressing
    const expectedId = await calculatePersonIdHash(normalizedEmail);
    
    // Check if this identity exists in the system
    try {
        const person = await getObjectByIdHash(expectedId, 'Person');
        if (person) {
            return expectedId;
        }
    } catch (e) {
        // Object not found, continue with search
    }

    // If not found by direct ID, search through contacts as fallback
    const others = await leuteModel.others();
    for (const someone of others) {
        const identities = someone.identities();
        for (const identity of identities) {
            const person = await getObjectByIdHash(identity, 'Person');
            if (person?.obj.email === normalizedEmail) {
                return identity;
            }
        }
    }
    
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
    if (!email) {
        throw new Error('Email is required for identity creation');
    }

    // Calculate expected Person ID
    const normalizedEmail = email.toLowerCase();
    const expectedId = await calculatePersonIdHash(normalizedEmail);

    // Check if Person already exists
    try {
        await getObjectByIdHash(expectedId, 'Person');
        console.log('[identity] Person exists:', expectedId);
    } catch (e) {
        // Person doesn't exist, create new Someone with shallow identity
        console.log('[identity] Creating new Person with email:', normalizedEmail);
        const someoneId = await leuteModel.createSomeoneWithShallowIdentity(normalizedEmail);
        const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
        const personId = await someone.mainIdentity();
        
        // Create profile for the person
        const profile = await leuteModel.createProfileForPerson(personId, personId);
        
        // Add name to person descriptions
        profile.personDescriptions = [{
            $type$: 'PersonName',
            name: name
        } as PersonName];
        
        if (imageHash) {
            profile.personDescriptions.push({
                $type$: 'ProfileImage',
                image: imageHash
            } as ProfileImage);
        }
        
        await profile.saveAndLoad();
        
        // Set status
        await profile.setStatus(name, 'lama.identity');
        await profile.saveAndLoad();
        
        // Add to contacts
        await leuteModel.addSomeoneElse(someoneId);
        
        return personId;
    }

    // Person exists, create Someone and Profile if needed
    console.log('[identity] Creating Someone for existing Person:', expectedId);
    const someoneId = await leuteModel.createSomeoneWithShallowIdentity(expectedId);
    const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
    
    // Create profile for the person
    const profile = await leuteModel.createProfileForPerson(expectedId, expectedId);
    
    // Add name to person descriptions
    profile.personDescriptions = [{
        $type$: 'PersonName',
        name: name
    } as PersonName];
    
    if (imageHash) {
        profile.personDescriptions.push({
            $type$: 'ProfileImage',
            image: imageHash
        } as ProfileImage);
    }
    
    await profile.saveAndLoad();
    
    // Set status
    await profile.setStatus(name, 'lama.identity');
    await profile.saveAndLoad();
    
    // Add to contacts
    await leuteModel.addSomeoneElse(someoneId);
    
    return expectedId;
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
    if (!email) {
        throw new Error('Email is required for identity creation');
    }

    const normalizedEmail = email.toLowerCase();
    const expectedId = await calculatePersonIdHash(normalizedEmail);

    // First try to find existing identity
    const existingId = await findSomeoneByEmail(leuteModel, email);
    if (existingId) {
        console.log('[identity] Found existing Someone:', existingId);
        // Get the Someone for this identity
        const someone = await leuteModel.getSomeone(existingId);
        if (someone) {
            // Add to contacts if not already there
            try {
                await leuteModel.addSomeoneElse(someone.idHash);
            } catch (e) {
                // Ignore error if already in contacts
            }
        }
        return existingId;
    }

    // No existing Someone found, create new identity
    console.log('[identity] Creating new identity for:', normalizedEmail);
    return createIdentityWithProfile(leuteModel, name, email, imageHash);
}

export default {
    findSomeoneByEmail,
    createIdentityWithProfile,
    createSomeoneWithDescription,
    calculatePersonIdHash
};