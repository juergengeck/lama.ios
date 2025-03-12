/**
 * ContactsManager
 * 
 * Integrates device contacts (from expo-contacts) with our LeuteModel-based contact system.
 * Device contacts are stored as additional profile objects within the LeuteModel system
 * to maintain consistency across platforms.
 */

import * as Contacts from 'expo-contacts';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { createPerson } from '@refinio/one.models/lib/misc/person.js';

interface DeviceContact {
  id: string;
  name: string;
  email?: string;
  phoneNumbers?: { label: string; number: string }[];
  imageAvailable?: boolean;
  image?: Contacts.Image;
}

// Helper function to cast types
function castToPersonIdHash(hash: string | SHA256IdHash<any>): SHA256IdHash<Person> {
  return hash as unknown as SHA256IdHash<Person>;
}

export class ContactsManager {
  private leuteModel: LeuteModel;
  private hasPermission: boolean = false;
  
  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
  }

  /**
   * Request permission to access device contacts
   * @returns True if permission granted, false otherwise
   */
  async requestPermission(): Promise<boolean> {
    const { status } = await Contacts.requestPermissionsAsync();
    this.hasPermission = status === 'granted';
    return this.hasPermission;
  }

  /**
   * Check if we have permission to access device contacts
   * @returns True if permission granted, false otherwise
   */
  async checkPermission(): Promise<boolean> {
    const { status } = await Contacts.getPermissionsAsync();
    this.hasPermission = status === 'granted';
    return this.hasPermission;
  }

  /**
   * Get all device contacts
   * @returns Array of device contacts
   */
  async getDeviceContacts(): Promise<DeviceContact[]> {
    if (!this.hasPermission && !(await this.requestPermission())) {
      return [];
    }

    const { data } = await Contacts.getContactsAsync({
      fields: [
        Contacts.Fields.ID,
        Contacts.Fields.Name,
        Contacts.Fields.Emails,
        Contacts.Fields.PhoneNumbers,
        Contacts.Fields.Image,
        Contacts.Fields.ImageAvailable,
      ],
    });

    return data
      .filter(contact => contact.id !== undefined)
      .map(contact => ({
        id: contact.id!,
        name: contact.name || 'Unknown',
        email: contact.emails?.[0]?.email,
        phoneNumbers: contact.phoneNumbers?.map(phone => ({
          label: phone.label || 'other',
          number: phone.number || '',
        })),
        imageAvailable: contact.imageAvailable,
        image: contact.image,
      }));
  }

  /**
   * Import device contacts into LeuteModel
   * Contacts are matched by email if possible
   * @returns Number of contacts imported
   */
  async importDeviceContacts(): Promise<number> {
    const deviceContacts = await this.getDeviceContacts();
    let importCount = 0;

    for (const contact of deviceContacts) {
      if (!contact.email) continue;

      try {
        // Find or create a someone based on the email
        const someoneId = await this.findOrCreateSomeoneByEmail(contact.email);
        if (someoneId) {
          // Add device contact info as an additional profile
          await this.addDeviceContactProfile(someoneId, contact);
          importCount++;
        }
      } catch (error) {
        console.error(`Failed to import contact ${contact.name}:`, error);
      }
    }

    return importCount;
  }

  /**
   * Find or create a someone by email address
   * @param email Email address to search for
   * @returns The Someone ID or null if it couldn't be created
   */
  private async findOrCreateSomeoneByEmail(email: string): Promise<SHA256IdHash<Someone> | null> {
    // Based on the API we've seen, we need to search through others()
    // to find someone with matching email
    const others = await this.leuteModel.others();
    
    for (const someone of others) {
      // Get all profiles for this someone
      const mainProfile = await someone.mainProfile();
      
      // Check if main profile contains email
      if (mainProfile && mainProfile.personDescriptions) {
        for (const description of mainProfile.personDescriptions) {
          // Look for email in descriptions
          if (description.$type$ === 'Email' && description.address === email) {
            return someone.idHash as SHA256IdHash<Someone>;
          }
        }
      }
    }

    // If no existing someone found with this email, create a new one
    try {
      // Create a person with this email
      const person = {
        $type$: 'Person',
        email
      };
      
      // Store the person object
      const result = await storeVersionedObject(person);
      const personId = ensureIdHash<Person>(result.idHash);
      
      // Create a profile for this person
      const profileId = `profile-${personId}-${Date.now()}`;
      const profile = await this.leuteModel.createProfileForPerson(personId, profileId);
      
      // Create an email description
      const emailDesc = {
        $type$: 'Email',
        address: email
      };
      
      // Create a name description
      const nameObj = {
        $type$: 'PersonName',
        name: email.split('@')[0] || 'Contact'
      };
      
      // Add descriptions to profile
      profile.personDescriptions.push(emailDesc, nameObj);
      await profile.saveAndLoad();
      
      // Add this someone to contacts - directly convert to SHA256IdHash<Person> type
      await this.leuteModel.addSomeoneElse(ensureIdHash<Person>(personId));
      console.log('[ContactsManager] Added new contact to contacts list');
      
      // Return the someone ID - don't try to verify with getSomeone immediately
      return personId as unknown as SHA256IdHash<Someone>;
    } catch (error) {
      console.error(`Failed to create someone with email ${email}:`, error);
      return null;
    }
  }

  /**
   * Add device contact information as an additional profile
   * @param someoneId SomeoneId to add profile to
   * @param contact Device contact information
   */
  private async addDeviceContactProfile(someoneId: SHA256IdHash<Someone>, contact: DeviceContact): Promise<void> {
    try {
      const someone = await this.leuteModel.getSomeone(someoneId as unknown as SHA256IdHash<Person>);
      if (!someone) return;

      // Get the main profile ID for this someone
      const mainProfile = await someone.mainProfile();
      if (!mainProfile) return;
      
      // Create a new profile for the device contact info
      const profileId = `device-contact-${contact.id}-${Date.now()}`;
      const profile = await this.leuteModel.createProfileForPerson(
        mainProfile.personId,
        profileId
      );
      
      // Create name description
      const nameObj = {
        $type$: 'PersonName',
        name: contact.name
      };
      
      // Create phone number descriptions if available
      const phoneDescs = contact.phoneNumbers?.map(phone => ({
        $type$: 'Phone',
        number: phone.number,
        type: phone.label
      })) || [];
      
      // Create email description if available
      const emailDescs = contact.email ? [{
        $type$: 'Email',
        address: contact.email
      }] : [];
      
      // Add device contact metadata
      const deviceContactDesc = {
        $type$: 'DeviceContact',
        deviceContactId: contact.id,
        source: 'expo-contacts'
      };
      
      // Add all descriptions to profile
      profile.personDescriptions.push(
        nameObj,
        deviceContactDesc,
        ...phoneDescs,
        ...emailDescs
      );
      
      // Save the profile
      await profile.saveAndLoad();
    } catch (error) {
      console.error(`Failed to add device contact profile for ${contact.name}:`, error);
    }
  }

  /**
   * Add a contact by email
   * 
   * @param email Email address to add
   * @returns The Person ID or undefined if it couldn't be created
   */
  async addContactByEmail(email: string): Promise<SHA256IdHash<Person> | undefined> {
    // First check if we already have this contact
    const others = await this.leuteModel.others();
    for (const someone of others) {
      const mainProfile = await someone.mainProfile();
      if (!mainProfile) continue;
      
      for (const description of mainProfile.personDescriptions) {
        // Look for email in descriptions
        if (description.$type$ === 'Email' && description.address === email) {
          // Return the personId for the existing someone
          return ensureIdHash<Person>(someone.personId);
        }
      }
    }

    // If no existing someone found with this email, create a new one
    try {
      // Create a person with this email
      const person = {
        $type$: 'Person',
        email
      };
      
      // Store the person object
      const result = await storeVersionedObject(person);
      const personId = ensureIdHash<Person>(result.idHash);
      
      // Create a profile for this person
      const profileId = `profile-${personId}-${Date.now()}`;
      const profile = await this.leuteModel.createProfileForPerson(personId, profileId);
      
      // Create an email description
      const emailDesc = {
        $type$: 'Email',
        address: email
      };
      
      // Create a name description
      const nameObj = {
        $type$: 'PersonName',
        name: email.split('@')[0] || 'Contact'
      };
      
      // Add descriptions to profile
      profile.personDescriptions.push(emailDesc, nameObj);
      await profile.saveAndLoad();
      
      // Add this person to contacts - LeuteModel.addSomeoneElse expects a SHA256IdHash<Person>
      await this.leuteModel.addSomeoneElse(castToPersonIdHash(personId));
      
      // Return the person ID
      return personId;
    } catch (error) {
      console.error(`Failed to create someone with email ${email}:`, error);
      return undefined;
    }
  }

  /**
   * Create a new contact with optional LLM data
   * @param contact Contact information including name, email, and optional LLM data
   * @returns Object containing the created someoneId, personId, and profileId
   */
  static async createContact(contact: {
    name: string;
    email: string;
    avatarUrl?: string;
    llmData?: {
      name: string;
      type: string;
      provider: string;
      parameters?: any;
    }
  }): Promise<{
    someoneId: string;
    personId: string;
    profileId: string;
  }> {
    console.log(`[ContactsManager] Creating contact: ${contact.name} (${contact.email})`);
    
    try {
      // Get LeuteModel instance
      const { default: LeuteModelClass } = await import('@refinio/one.models/lib/models/Leute/LeuteModel.js');
      const leuteModel = await LeuteModelClass.get();
      
      // Create a person with this email
      console.log(`[ContactsManager] Creating person with email: ${contact.email}`);
      const personId = await createPerson(contact.email);
      console.log(`[ContactsManager] Created person with ID: ${personId}`);
      
      // Get ProfileModel to create a profile
      const { default: ProfileModelClass } = await import('@refinio/one.models/lib/models/Leute/ProfileModel.js');
      
      // Create a profile for this person
      console.log(`[ContactsManager] Creating profile for person ID: ${personId}`);
      const profile = await ProfileModelClass.constructWithNewProfile(
        personId,
        leuteModel.currentPersonId, // Use current user as owner
        { avatarUrl: contact.avatarUrl || '' }
      );
      
      // Create descriptors for the profile
      const descriptors = [];
      
      // Add name descriptor
      descriptors.push({
        $type$: 'PersonName',
        displayName: contact.name
      });
      
      // Add email descriptor
      descriptors.push({
        $type$: 'Email',
        address: contact.email
      });
      
      // Add LLM descriptor if provided
      if (contact.llmData) {
        descriptors.push({
          $type$: 'LLM',
          name: contact.llmData.name,
          modelType: contact.llmData.type,
          provider: contact.llmData.provider,
          parameters: contact.llmData.parameters || {}
        });
        
        // For AI models, also add organization descriptor
        descriptors.push({
          $type$: 'OrganisationName',
          name: 'AI Model'
        });
        
        console.log(`[ContactsManager] Added LLM descriptor for ${contact.llmData.name}`);
      }
      
      // Add all descriptors to profile
      profile.personDescriptions = descriptors;
      console.log(`[ContactsManager] Added ${descriptors.length} descriptors to profile`);
      
      // Save the profile
      await profile.saveAndLoad();
      console.log(`[ContactsManager] Saved profile with ID: ${profile.idHash}`);
      
      // Add this person to contacts
      console.log(`[ContactsManager] Adding person ${personId} to contacts`);
      await leuteModel.addSomeoneElse(personId);
      
      // Get the Someone ID after adding to contacts
      const someone = leuteModel.getSomeone(personId);
      if (!someone) {
        throw new Error(`Failed to get Someone for person ID: ${personId}`);
      }
      
      console.log(`[ContactsManager] Successfully created contact: ${someone.idHash}`);
      
      return {
        someoneId: someone.idHash,
        personId: personId.toString(),
        profileId: profile.idHash
      };
    } catch (error) {
      console.error(`[ContactsManager] Error creating contact:`, error);
      throw new Error(`Failed to create contact: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} 