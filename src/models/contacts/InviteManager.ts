/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * based on the LeuteModel system.
 * 
 * This implementation leverages one.core and one.models as much as possible
 * by using their serialization and object storage mechanisms.
 */

import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { serializeWithType } from '@refinio/one.core/lib/util/promise.js';
import { AppModel } from '@src/models/AppModel';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Define a simple type for our QR code data
// This mirrors how we would naturally structure the data in one.core
interface ContactInviteData {
  $type$: 'ContactInvite';
  personId: string;
  profileId: string;
  displayName?: string;
  appId: string;
}

export enum InviteFormat {
  QR_CODE = 'qrcode',
  DEEP_LINK = 'deeplink',
  TEXT = 'text'
}

/**
 * Create a Someone ID hash from a Person ID hash
 * This creates a minimal Someone object with the immutable fields
 * and calculates its ID hash using the content-addressing system
 */
async function createSomeoneIdFromPersonId(personId: SHA256IdHash<Person>): Promise<SHA256IdHash<Someone>> {
  // Create a minimal Someone object with just the required immutable fields
  const someoneObj = {
    $type$: 'Someone',
    someoneId: personId,
    // Add other required immutable fields if needed
  };
  
  // Calculate the ID hash directly from the object
  return await calculateIdHashOfObj(someoneObj) as SHA256IdHash<Someone>;
}

export class InviteManager {
  private model: AppModel;
  private appId: string;

  constructor(model: AppModel, appId: string) {
    this.model = model;
    this.appId = appId;
  }

  /**
   * Generate invite data for the current user
   * @returns JSON string representing the invite data, suitable for QR code
   */
  async generateInviteData(): Promise<string> {
    if (!this.model.leuteModel) {
      throw new Error('LeuteModel not available');
    }
    
    // Get the current user details
    const me = await this.model.leuteModel.me();
    
    // Get the profile to access person ID
    const profile = await me.mainProfile();
    if (!profile) {
      throw new Error('Main profile not available');
    }
    
    // Get person ID from profile
    const personId = profile.personId;
    
    // Try to get display name from profile descriptions
    let displayName: string | undefined;
    try {
      // Look for PersonName in profile descriptions
      const nameDesc = profile.personDescriptions?.find(
        (desc: any) => desc?.$type$ === 'PersonName'
      );
      displayName = nameDesc?.name || nameDesc?.displayName;
    } catch (error) {
      console.log('Could not get own display name');
    }
    
    // Create the invite data using the one.core type system pattern
    const inviteData: ContactInviteData = {
      $type$: 'ContactInvite',
      personId: personId.toString(),
      profileId: profile.idHash,
      displayName,
      appId: this.appId
    };
    
    // Use JSON stringify directly since we've already structured the data
    return JSON.stringify(inviteData);
  }
  
  /**
   * Process received invite data and add the contact
   * @param inviteDataString JSON string from QR code or link
   * @returns True if successful, false otherwise
   */
  async processInvite(inviteDataString: string): Promise<boolean> {
    if (!this.model.leuteModel) {
      throw new Error('LeuteModel not available');
    }

    try {
      // Parse the invite data
      const data = JSON.parse(inviteDataString);
      
      // Validate the data - should have a proper one.core type structure
      if (!data.$type$ || data.$type$ !== 'ContactInvite' || !data.personId) {
        console.error('Invalid invite data format');
        return false;
      }
      
      // Add the contact to our system using LeuteModel
      // First create a Someone ID from the Person ID
      const personIdHash = ensureIdHash<Person>(data.personId);
      const someoneIdHash = await createSomeoneIdFromPersonId(personIdHash);
      await this.model.addContact(someoneIdHash);
      console.log('[InviteManager] Successfully added contact from invite');
      
      // Ensure the contact is saved to persistent storage
      try {
        // Use type assertion to access saveLeuteState which might be available on AppModel but not on base Model
        const modelWithSave = this.model as unknown as { saveLeuteState?: () => Promise<void> };
        if (modelWithSave.saveLeuteState) {
          await modelWithSave.saveLeuteState();
          console.log('[InviteManager] Explicitly saved LeuteModel state to persist contact');
        } else {
          // Trigger the onUpdated event which should prompt a save
          (this.model.leuteModel as any).onUpdated.emit();
          console.log('[InviteManager] Triggered LeuteModel save via onUpdated event');
        }
      } catch (saveError) {
        console.warn('[InviteManager] Warning: Failed to explicitly save contact:', saveError);
        // Continue anyway since the contact was already added
      }
      
      return true;
    } catch (error) {
      console.error('Failed to process invite:', error);
      return false;
    }
  }
  
  /**
   * Generate a deep link for invitation
   * @returns A deep link URL for the invite
   */
  async generateDeepLink(): Promise<string> {
    const inviteData = await this.generateInviteData();
    
    // Create a URL-safe version of the data
    const encodedData = encodeURIComponent(inviteData);
    
    // Generate deep link
    return `lama://contact/invite/${encodedData}`;
  }
  
  /**
   * Generate a text form invite
   * This can be copied and pasted
   * @returns A text representation of the invite
   */
  async generateTextInvite(): Promise<string> {
    const inviteData = await this.generateInviteData();
    
    return `LAMA.ONE CONTACT INVITE\n${inviteData}`;
  }
  
  /**
   * Parse a text invite
   * @param textInvite The text invite string
   * @returns The parsed invite data or null if invalid
   */
  parseTextInvite(textInvite: string): string | null {
    try {
      // Extract the data part
      const dataRegex = /LAMA.ONE CONTACT INVITE\n([\s\S]+)/;
      const match = textInvite.match(dataRegex);
      
      if (!match || !match[1]) {
        return null;
      }
      
      return match[1];
    } catch (error) {
      console.error('Failed to parse text invite:', error);
      return null;
    }
  }
  
  /**
   * Extract invite data from a deep link
   * @param deepLink The deep link URL
   * @returns The parsed invite data or null if invalid
   */
  parseDeepLink(deepLink: string): string | null {
    try {
      // Extract the data part
      const dataRegex = /lama:\/\/contact\/invite\/([^?&#]+)/;
      const match = deepLink.match(dataRegex);
      
      if (!match || !match[1]) {
        return null;
      }
      
      // Decode the URL-encoded data
      return decodeURIComponent(match[1]);
    } catch (error) {
      console.error('Failed to parse deep link:', error);
      return null;
    }
  }
} 