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
import { Model } from '@src/models/Model';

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
  private model: Model;
  private appId: string;

  constructor(model: Model, appId: string) {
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
    
    // Get the current user's person ID
    const me = await this.model.leuteModel.me();
    const personId = await me.mainIdentity();
    
    // Get the main profile
    const profile = await me.mainProfile();
    
    // Try to get display name
    let displayName: string | undefined;
    try {
      displayName = await me.getMainProfileDisplayName();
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
    
    // Use one.core serialization
    const serialized = await serializeWithType(inviteData);
    return JSON.stringify(serialized);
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
      // Use ensureIdHash for proper typing
      await this.model.leuteModel.addSomeoneElse(ensureIdHash(data.personId));
      console.log('[InviteManager] Successfully added contact from invite');
      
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