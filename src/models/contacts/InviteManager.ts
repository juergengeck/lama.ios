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
import { createContact } from '../../utils/contactUtils';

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
   * Process an invitation by creating a contact from the invite data
   * 
   * @param inviteDataString JSON string containing invitation data
   * @returns True if successful, false otherwise
   */
  async processInvite(inviteDataString: string): Promise<boolean> {
    try {
      console.log('[InviteManager] Processing invite data:', inviteDataString);
      
      // Decode and parse the invite data
      let inviteDataObj: ContactInviteData;
      try {
        const jsonData = atob(inviteDataString);
        inviteDataObj = JSON.parse(jsonData);
        
        if (!inviteDataObj || inviteDataObj.$type$ !== 'ContactInvite') {
          throw new Error('Invalid invite format');
        }
      } catch (e) {
        console.error('[InviteManager] Failed to parse invite data:', e);
        return false;
      }
      
      console.log('[InviteManager] Parsed invite data:', inviteDataObj);
      
      // Get person ID from invite
      const personIdHash = ensureIdHash<Person>(inviteDataObj.personId);
      
      // First check if we already have a Someone for this Person
      try {
        const existingSomeone = await this.model.leuteModel.getSomeone(personIdHash);
        if (existingSomeone) {
          console.log(`[InviteManager] Contact already exists, adding to contacts`);
          await this.model.leuteModel.addSomeoneElse(existingSomeone.idHash);
          return true;
        }
      } catch (error) {
        console.log(`[InviteManager] No existing Someone found, will create new`);
      }
      
      // Generate a fake email from the person ID for creating the contact
      // This ensures we have a valid format for the contact creation function
      const email = `invite-${personIdHash}@invite.local`;
      
      // Create the contact using the canonical contact creation function
      const result = await createContact(
        email,
        this.model.leuteModel,
        {
          displayName: inviteDataObj.displayName || 'Invited Contact',
          isAI: false
        }
      );
      
      console.log('[InviteManager] Successfully created contact from invite');
      return true;
    } catch (error) {
      console.error('[InviteManager] Failed to process invite:', error);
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