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
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { AppModel } from '../AppModel';

// To fix TypeScript errors, we need to import the actual ProfileModel
import ProfileModelActual from '@refinio/one.models/lib/models/Leute/ProfileModel.js';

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

export class ContactsManager {
  private leuteModel: any; // Use any to avoid TypeScript errors with methods that exist but aren't in the type definition
  private appModel: AppModel;
  private hasPermission: boolean = false;
  
  constructor(leuteModel: LeuteModel, appModel: AppModel) {
    this.leuteModel = leuteModel;
    this.appModel = appModel;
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
    try {
      // First check if we already have this contact
      const others = await this.leuteModel.others();
      for (const someone of others) {
        const mainProfile = await someone.mainProfile();
        if (!mainProfile) continue;
        
        for (const description of mainProfile.personDescriptions) {
          // Look for email in descriptions
          if (description.$type$ === 'Email' && description.address === email) {
            // Return the personId for the existing someone
            return someone.personId as unknown as SHA256IdHash<Someone>;
          }
        }
      }
      
      // If no existing someone found with this email, create a new one
      // Create a person with this email
      const person = {
        $type$: 'Person',
        email
      };
      
      // Store the person object
      const result = await storeVersionedObject(person);
      const personId = result.idHash as unknown as SHA256IdHash<Person>;
      
      // Log the leute.other array before adding the contact
      const leuteObj = this.leuteModel.leute;
      console.log('[ContactsManager] BEFORE adding contact - leute.other contents:');
      console.log(JSON.stringify(leuteObj.other, null, 2));
      
      // Create a someone and profile for this person
      const someoneId = await createSomeoneIdFromPersonId(personId);
      console.log(`[ContactsManager] Created someone ID ${someoneId} for person ${personId}`);
      
      // Create profile for this person
      const profile = await ProfileModelActual.constructWithNewProfile(personId, personId, 'default');
      
      // Add a name and email description to the profile
      const emailDesc = { $type$: 'Email', address: email };
      const nameObj = { $type$: 'PersonName', name: email.split('@')[0] };
      profile.personDescriptions = profile.personDescriptions || [];
      profile.personDescriptions.push(emailDesc, nameObj);
      
      // Save the profile
      await profile.saveAndLoad();
      console.log('[ContactsManager] Saved profile with email and name');
      
      // Add this someone to contacts - USING THE DIRECT METHOD that operates on our active state
      console.log(`[ContactsManager] Adding someone to contacts directly: ${someoneId}`);
      await this.appModel.addContact(someoneId);
      
      console.log('[ContactsManager] Added new contact to contacts list');
      
      // Log the leute.other array after adding the contact
      console.log('[ContactsManager] AFTER adding contact - leute.other contents:');
      console.log(JSON.stringify(leuteObj.other, null, 2));
      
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
      
      // Save the profile - this is necessary because we're modifying the profile directly
      await profile.saveAndLoad();
      console.log(`[ContactsManager] Saved device contact profile for ${contact.name}`);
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
      
      // Create Someone ID
      const someoneId = await createSomeoneIdFromPersonId(personId);
      
      // Add this someone directly to contacts 
      await this.appModel.addContact(someoneId);
      console.log(`[ContactsManager] Added person ${personId} to contacts directly`);
      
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
      
      // Save the profile as we've modified it directly
      await profile.saveAndLoad();
      console.log(`[ContactsManager] Saved profile with email and name`);
      
      // Return the person ID
      return personId;
    } catch (error) {
      console.error(`Failed to create someone with email ${email}:`, error);
      return undefined;
    }
  }

  /**
   * Create a new contact with name and email
   * Static method that requires passing in the LeuteModel instance
   * @param leuteModel LeuteModel instance to use
   * @param contact Contact information including name, email, and optional LLM data
   * @returns Object containing the created someoneId, personId, and profileId
   */
  static async createContact(
    leuteModel: any,
    contact: {
      name: string;
      email: string;
      avatarUrl?: string;
      llmData?: {
        name: string;
        type: string;
        provider: string;
        modelName: string;
        contextSize: number;
        parameters?: Record<string, any>;
      };
    },
    appModel: AppModel
  ): Promise<{
    someoneId: string;
    personId: string;
    profileId: string;
  }> {
    console.log(`[ContactsManager] Creating contact: ${contact.name} (${contact.email})`);
    
    try {
      // Create a person with this email
      console.log(`[ContactsManager] Creating person with email: ${contact.email}`);
      const personId = await createPerson(contact.email);
      console.log(`[ContactsManager] Created person with ID: ${personId}`);
      
      // Add this person to contacts
      console.log(`[ContactsManager] Creating Someone ID for person ${personId}`);
      const someoneId = await createSomeoneIdFromPersonId(personId);
      console.log(`[ContactsManager] Adding Someone to contacts directly`);
      
      // Add contact directly to the active leute.other array
      await appModel.addContact(someoneId);
      console.log(`[ContactsManager] Successfully added someone to contacts`);
      
      // Now create the profile for this person
      console.log(`[ContactsManager] Creating profile for person ID: ${personId}`);
      const profile = await leuteModel.createProfileForPerson(
        personId
      );
      
      // Set avatar URL if provided
      if (contact.avatarUrl) {
        await profile.updateAvatarURL(contact.avatarUrl);
      }
      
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
      
      // Save the profile - necessary because we modified it directly
      await profile.saveAndLoad();
      console.log(`[ContactsManager] Saved profile with ID: ${profile.idHash}`);
      
      // Now that everything is set up, we can retrieve the Someone to get its proper ID
      const someone = await leuteModel.getSomeone(personId);
      if (!someone) {
        throw new Error(`Failed to get Someone for person ID: ${personId}`);
      }
      
      console.log(`[ContactsManager] Successfully created contact`);
      
      return {
        someoneId: someoneId.toString(),
        personId: personId.toString(),
        profileId: profile.idHash
      };
    } catch (error) {
      console.error(`[ContactsManager] Error creating contact:`, error);
      throw new Error(`Failed to create contact: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} 