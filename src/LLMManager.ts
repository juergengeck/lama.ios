import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';

export class LLMManager {
    private readonly leuteModel: LeuteModel;

    constructor(leuteModel: LeuteModel) {
        this.leuteModel = leuteModel;
    }

    /**
     * Ensures a profile and someone object exist for a given personId
     * @param personId The person ID to ensure objects for
     * @returns The profile and someone objects
     */
    public async ensureProfileAndSomeone(personId: SHA256IdHash<Person>): Promise<{ profile: ProfileModel; someone: SomeoneModel }> {
        console.log('[LLMManager] Creating or finding identity for:', personId);
        
        // First try to find existing profile and someone
        console.log('[LLMManager] Checking for existing profile...');
        const existingProfile = await this.leuteModel.getMainProfile(personId).catch(() => undefined);
        console.log('[LLMManager] Existing profile:', existingProfile?.idHash);

        console.log('[LLMManager] Checking for existing someone...');
        const existingSomeone = await this.leuteModel.getSomeone(personId);
        console.log('[LLMManager] Existing someone:', existingSomeone?.idHash);
        
        if (existingProfile && existingSomeone) {
            console.log('[LLMManager] Found existing profile and someone');
            return { profile: existingProfile, someone: existingSomeone };
        }

        // Create new profile and someone if not found
        console.log('[LLMManager] Creating new profile and someone');
        console.log('[LLMManager] Creating someone with shallow identity...');
        const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(personId);
        console.log('[LLMManager] Created someone with ID:', someoneId);

        console.log('[LLMManager] Getting someone object...');
        const someone = await this.leuteModel.getSomeone(personId);
        console.log('[LLMManager] Retrieved someone:', someone?.idHash);

        console.log('[LLMManager] Getting profile...');
        const profile = await this.leuteModel.getMainProfile(personId);
        console.log('[LLMManager] Retrieved profile:', profile?.idHash);

        if (!someone || !profile) {
            console.error('[LLMManager] Failed to create profile or someone');
            throw new Error('Failed to create profile or someone');
        }

        // Add to contacts
        console.log('[LLMManager] Getting current contacts...');
        const beforeContacts = await this.leuteModel.others();
        console.log('[LLMManager] Current contacts:', beforeContacts.length);
        console.log('[LLMManager] Contact IDs:', beforeContacts.map(c => c.idHash).join(', '));

        console.log('[LLMManager] Adding to contacts...');
        await this.leuteModel.addSomeoneElse(someoneId);
        console.log('[LLMManager] Added contact, getting updated list...');

        // Verify contact was added
        const afterContacts = await this.leuteModel.others();
        console.log('[LLMManager] Contacts after add:', afterContacts.length);
        console.log('[LLMManager] Contact IDs after add:', afterContacts.map(c => c.idHash).join(', '));

        // Check if contact exists in list
        const addedContact = afterContacts.some(contact => contact.idHash === someoneId);
        console.log('[LLMManager] Contact found in list:', addedContact);

        if (!addedContact) {
            console.error('[LLMManager] Contact not found in contacts list');
            throw new Error('Contact not found after addition');
        }

        console.log('[LLMManager] Contact addition verified successfully');
        return { profile, someone };
    }
} 