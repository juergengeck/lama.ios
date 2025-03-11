/**
 * Contact Utilities
 * 
 * Utility functions for creating and managing contacts.
 * These are based on one.leute's implementation to ensure compatibility.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { BLOB, Person } from '@refinio/one.core/lib/recipes.js';
import SomeoneModelDefault from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

// We can now use SomeoneModel directly since we've updated its type declaration in one-models.d.ts

/**
 * Creates new someone with a profile name, following one.leute patterns
 *
 * @param leuteModel - The LeuteModel instance
 * @param name - Name for the contact
 * @param email - Optional email for the contact
 * @param imageHash - Optional profile image
 * @returns The Person ID hash
 */
export async function createSomeoneWithDescription(
    leuteModel: LeuteModel,
    name: string,
    email?: string,
    imageHash?: SHA256Hash<BLOB>
): Promise<SHA256IdHash<Person>> {
    const someoneId = await leuteModel.createSomeoneWithShallowIdentity(email);
    
    // Use type assertion to access the static method
    // This is necessary because the TypeScript type system doesn't recognize static methods
    // on the default export correctly
    const SomeoneModelWithStatics = SomeoneModelDefault as any;
    const someone = await SomeoneModelWithStatics.constructFromLatestVersion(someoneId);
    
    const profile = await someone.mainProfile();
    profile.personDescriptions.push({$type$: 'PersonName', name: name});
    
    if (imageHash) {
        profile.personDescriptions.push({
            $type$: 'ProfileImage',
            image: imageHash
        });
    }
    
    if (email) {
        profile.communicationEndpoints.push({$type$: 'Email', email: email});
    }
    
    await profile.saveAndLoad();
    return await someone.mainIdentity();
} 