/**
 * ContactCreationService - Handles automatic contact creation during pairing
 * 
 * This service fixes the issue where PairingManager's automatic contact creation
 * doesn't work properly, causing leuteModel.others() to return empty results
 * despite successful network connections.
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';

export class ContactCreationService {
    private leuteModel: LeuteModel;

    constructor(leuteModel: LeuteModel) {
        this.leuteModel = leuteModel;
    }

    /**
     * Create a contact for a Person ID after successful pairing
     * This follows the proper one.models contact creation pattern
     */
    public async createContactFromPairing(
        remotePersonId: SHA256IdHash<Person>,
        remoteInstanceId?: string,
        token?: string
    ): Promise<boolean> {
        console.log('[ContactCreationService] Creating contact for paired Person:', remotePersonId.toString().slice(0, 16) + '...');

        try {
            // Check if contact already exists
            const existingContacts = await this.leuteModel.others();
            
            // Check each contact to see if one already exists for this Person ID
            for (const contact of existingContacts) {
                try {
                    const contactPersonId = await contact.mainIdentity();
                    if (contactPersonId.toString() === remotePersonId.toString()) {
                        console.log('[ContactCreationService] Contact already exists for Person ID');
                        
                        // Even if contact exists, ensure topic exists for messaging
                        await this.ensureTopicExists(remotePersonId);
                        
                        return true; // Already exists, success
                    }
                } catch (error) {
                    console.warn('[ContactCreationService] Error checking existing contact:', error);
                }
            }

            console.log('[ContactCreationService] Creating new contact for paired Person...');

            // Try to get the Person object first
            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            let personResult;
            try {
                personResult = await getObjectByIdHash(remotePersonId, 'Person');
                if (!personResult?.obj) {
                    console.warn('[ContactCreationService] Person object not found in storage, contact creation may fail');
                }
            } catch (error) {
                console.warn('[ContactCreationService] Error retrieving Person object:', error);
            }

            // FIXED: Use existing Someone object for this Person ID instead of creating duplicates
            console.log('[ContactCreationService] Looking for existing Someone for Person...');
            let someoneIdHash;
            
            try {
                // First, try to get existing Someone object for this Person ID using ONE core
                const existingSomeone = await this.leuteModel.getSomeone(remotePersonId);
                
                if (existingSomeone) {
                    someoneIdHash = existingSomeone.idHash;
                    console.log('[ContactCreationService] ✅ Found existing Someone object:', someoneIdHash.toString().slice(0, 16) + '...');
                } else {
                    // Only create a new Someone if none exists for this Person ID
                    console.log('[ContactCreationService] No existing Someone found, creating new one...');
                    
                    try {
                        someoneIdHash = await this.leuteModel.createSomeoneWithShallowIdentity(remotePersonId);
                        console.log('[ContactCreationService] ✅ New Someone created:', someoneIdHash.toString().slice(0, 16) + '...');
                    } catch (createError) {
                        // Handle "Person already exists" error gracefully
                        if (createError instanceof Error && createError.message.includes('Person already exists')) {
                            console.log('[ContactCreationService] Person already exists (from pairing), creating Someone for existing Person...');
                            
                            // Create Someone using the manual approach for existing Person
                            const { createProfileAndSomeoneForPerson } = await import('../utils/contactUtils');
                            const someone = await createProfileAndSomeoneForPerson(remotePersonId, this.leuteModel);
                            someoneIdHash = someone.idHash;
                            console.log('[ContactCreationService] ✅ Someone created for existing Person:', someoneIdHash.toString().slice(0, 16) + '...');
                        } else {
                            throw createError; // Re-throw if it's a different error
                        }
                    }
                }
                
            } catch (getSomeoneError) {
                console.warn('[ContactCreationService] Error getting existing Someone, falling back to create:', getSomeoneError);
                
                try {
                    someoneIdHash = await this.leuteModel.createSomeoneWithShallowIdentity(remotePersonId);
                    console.log('[ContactCreationService] ✅ Fallback Someone created:', someoneIdHash.toString().slice(0, 16) + '...');
                } catch (fallbackError) {
                    // Handle "Person already exists" error in fallback case too
                    if (fallbackError instanceof Error && fallbackError.message.includes('Person already exists')) {
                        console.log('[ContactCreationService] Person already exists in fallback, creating Someone for existing Person...');
                        
                        const { createProfileAndSomeoneForPerson } = await import('../utils/contactUtils');
                        const someone = await createProfileAndSomeoneForPerson(remotePersonId, this.leuteModel);
                        someoneIdHash = someone.idHash;
                        console.log('[ContactCreationService] ✅ Fallback Someone created for existing Person:', someoneIdHash.toString().slice(0, 16) + '...');
                    } else {
                        throw fallbackError; // Re-throw if it's a different error
                    }
                }
            }
            
            if (!someoneIdHash) {
                throw new Error('Failed to get or create Someone for Person');
            }
            
            // Add the Someone to contacts
            console.log('[ContactCreationService] Adding Someone to contacts...');
            await this.leuteModel.addSomeoneElse(someoneIdHash);
            console.log('[ContactCreationService] ✅ Contact added to LeuteModel');
            
            // Enable connection to this new diary contact
            console.log('[ContactCreationService] Enabling connection to new diary contact...');
            try {
                const { ModelService } = await import('../services/ModelService');
                const appModel = ModelService.getModel();
                
                if (appModel?.enableConnectionToDiaryContact) {
                    const connectionEnabled = await appModel.enableConnectionToDiaryContact(remotePersonId);
                    if (connectionEnabled) {
                        console.log('[ContactCreationService] ✅ Connection enabled to new diary contact');
                    } else {
                        console.warn('[ContactCreationService] ⚠️ Could not enable connection to diary contact');
                    }
                } else {
                    console.warn('[ContactCreationService] ⚠️ AppModel.enableConnectionToDiaryContact not available');
                }
            } catch (connectionError) {
                console.warn('[ContactCreationService] Error enabling connection to diary contact:', connectionError);
                // Don't fail the whole operation for this
            }
            
            // Create one-to-one topic for messaging  
            await this.ensureTopicExists(remotePersonId);
            
            console.log('[ContactCreationService] ✅ Contact and topic creation completed successfully');
            return true;

        } catch (error) {
            console.error('[ContactCreationService] ❌ Contact creation failed:', error);
            return false;
        }
    }
    
    /**
     * Ensure a one-to-one topic exists for messaging with the given Person
     */
    private async ensureTopicExists(remotePersonId: SHA256IdHash<Person>): Promise<void> {
        try {
            console.log('[ContactCreationService] Ensuring topic exists for messaging...');
            
            // Get the app model to access TopicModel
            const { ModelService } = await import('../services/ModelService');
            const appModel = ModelService.getModel();
            
            if (appModel?.topicModel) {
                // Get my Person ID
                const myPersonId = await this.leuteModel.myMainIdentity();
                
                if (myPersonId) {
                    // Simply call createOneToOneTopic - it's idempotent and handles everything
                    console.log('[ContactCreationService] Creating/ensuring one-to-one topic...');
                    const topic = await appModel.topicModel.createOneToOneTopic(myPersonId, remotePersonId);
                    console.log('[ContactCreationService] ✅ Topic ensured:', topic.id);
                } else {
                    console.error('[ContactCreationService] ❌ Cannot get my Person ID');
                    throw new Error('Cannot get my Person ID for topic creation');
                }
            } else {
                console.error('[ContactCreationService] ❌ TopicModel not available');
                throw new Error('TopicModel not available for topic creation');
            }
        } catch (error: any) {
            console.error('[ContactCreationService] ❌ Failed to ensure topic exists:', error);
            throw error;
        }
    }

    /**
     * Scan for Person IDs with connections but no contacts and create missing contacts
     * This can fix the "connections exist but no contacts" situation
     */
    public async fixMissingContactsForConnections(connectionMap: Map<string, any[]>): Promise<number> {
        console.log('[ContactCreationService] Scanning for missing contacts...');
        
        let fixedCount = 0;
        const existingContacts = await this.leuteModel.others();
        const existingPersonIds = new Set<string>();

        // Get all existing Person IDs from contacts
        for (const contact of existingContacts) {
            try {
                const personId = await contact.mainIdentity();
                existingPersonIds.add(personId.toString());
            } catch (error) {
                console.warn('[ContactCreationService] Error getting Person ID from contact:', error);
            }
        }

        // Check each connected Person ID
        for (const [personIdString, connections] of connectionMap.entries()) {
            if (!existingPersonIds.has(personIdString)) {
                console.log(`[ContactCreationService] Found connected Person without contact: ${personIdString.slice(0, 16)}...`);
                
                try {
                    // Convert string back to SHA256IdHash<Person>
                    const personId = personIdString as SHA256IdHash<Person>;
                    const success = await this.createContactFromPairing(personId);
                    if (success) {
                        fixedCount++;
                        console.log(`[ContactCreationService] ✅ Created missing contact for Person ${personIdString.slice(0, 16)}...`);
                    }
                } catch (error) {
                    console.error(`[ContactCreationService] ❌ Failed to create contact for Person ${personIdString.slice(0, 16)}...:`, error);
                }
            }
        }

        console.log(`[ContactCreationService] Fixed ${fixedCount} missing contacts`);
        return fixedCount;
    }

    /**
     * Get diagnostic information about contacts vs connections
     */
    public async getDiagnosticInfo(): Promise<{
        contactsCount: number;
        connectionsCount: number;
        missingContacts: string[];
        status: 'ok' | 'mismatch' | 'empty';
    }> {
        try {
            const contacts = await this.leuteModel.others();
            const contactsCount = contacts.length;

            // This would need to be passed in or accessed from AppModel
            // For now, return basic info
            return {
                contactsCount,
                connectionsCount: 0, // Would need ConnectionsModel access
                missingContacts: [],
                status: contactsCount === 0 ? 'empty' : 'ok'
            };
        } catch (error) {
            console.error('[ContactCreationService] Error getting diagnostic info:', error);
            return {
                contactsCount: 0,
                connectionsCount: 0,
                missingContacts: [],
                status: 'empty'
            };
        }
    }
} 