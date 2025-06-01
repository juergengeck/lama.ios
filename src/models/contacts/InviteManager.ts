/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * using the proper one.leute pattern for peer-to-peer connections.
 * 
 * This handles connection parameters (token, publicKey, websocket URL) that allow
 * two ONE instances to establish direct peer-to-peer connections.
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';
import { Buffer } from 'buffer';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';

// Add type-only imports for ProfileModel and SomeoneModel
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { serializeWithType } from '@refinio/one.core/lib/util/promise.js';
import { AppModel } from '@src/models/AppModel';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeBase64StringAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type { LeuteModel } from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
// Use dynamic imports to avoid TypeScript module resolution issues
// import PairingManager from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
// import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
// import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
// import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';

// Define the connection invitation data format used by one.leute PairingManager
interface ConnectionInvite {
  token: string;
  publicKey: string; // HexString
  url: string; // WebSocket URL for the communication server
}

// Define our own ContactInvite format for generating QR codes 
interface ContactInviteData {
  $type$: 'ContactInvite';
  identity: any;
  displayName?: string;
  appId: string;
}

/**
 * Default avatar image as base64 string for new contacts
 */
const defaultAvatarBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/**
 * Configuration for web invitation URLs
 * Uses edda.one as the default domain for invitation links
 */
const INVITE_CONFIG = {
  BASE_URL: 'https://edda.one',
  INVITE_PATH: '/invites/invitePartner/',
  INVITE_PARAMS: '?invited=true'
};

/**
 * Invitation Manager for creating and processing invitations
 */
export class InviteManager {
  private leuteModel: LeuteModel;

  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
  }

  /**
   * Accepts an invitation by URL and creates necessary connections
   * 
   * @param inviteUrl The invitation URL from QR code or link
   * @returns Promise that resolves when invitation is accepted
   */
  async acceptInvitationFromUrl(inviteUrl: string): Promise<void> {
    try {
      console.log('Accepting invitation from URL:', inviteUrl);
      
      // Import NetworkSettingsService and delegate to its acceptInvitationFromUrl method
      const { getNetworkSettingsService } = await import('../../services/NetworkSettingsService');
      const networkService = getNetworkSettingsService();

      // Use NetworkSettingsService to handle the invitation
      console.log('Delegating to NetworkSettingsService.acceptInvitationFromUrl...');
      const success = await networkService.acceptInvitationFromUrl(inviteUrl);
      
      if (!success) {
        throw new Error('Failed to accept invitation via NetworkSettingsService');
      }

      console.log('✅ Invitation connection established successfully');

    } catch (error) {
      console.error('❌ Failed to accept invitation:', error);
      throw error;
    }
  }

  /**
   * Creates an invitation URL that can be shared via QR code or text
   */
  async createInvitationUrl(): Promise<string> {
    try {
      const me = await this.leuteModel.me();
      if (!me) {
        throw new Error('User not initialized');
      }

      const myPersonId = await me.mainIdentity();
      if (!myPersonId) {
        throw new Error('Unable to get user identity');
      }

      const myInstanceId = getInstanceIdHash();
      if (!myInstanceId) {
        throw new Error('Instance not initialized');
      }

      // Generate a token for this invitation
      const token = this.generateInvitationToken();

      // Create invitation URL
      const inviteUrl = `one://invite?person=${myPersonId}&instance=${myInstanceId}&token=${token}`;
      
      console.log('Created invitation URL:', inviteUrl);
      return inviteUrl;

    } catch (error) {
      console.error('Failed to create invitation URL:', error);
      throw error;
    }
  }

  /**
   * Creates a contact from a successful pairing connection
   * Uses proper one.core singleton access and object creation patterns
   * 
   * @param initiatedLocally Whether this pairing was initiated locally
   * @param localPersonId Our Person ID
   * @param localInstanceId Our Instance ID  
   * @param remotePersonId Remote Person ID
   * @param remoteInstanceId Remote Instance ID
   * @param token Authentication token used for pairing
   */
  private async createContactFromPairing(
    initiatedLocally: boolean,
    localPersonId: SHA256IdHash<Person>,
    localInstanceId: SHA256IdHash<Instance>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>,
    token: string
  ): Promise<void> {
    try {
      console.log('Creating contact from successful pairing...');
      
      // First check if Person exists using one.core storage APIs
      console.log('Checking if Person exists in storage...');
      let personResult;
      try {
        personResult = await getObjectByIdHash(remotePersonId, 'Person');
        console.log('✅ Person found in storage:', personResult?.obj);
      } catch (error) {
        console.log('Person not found in storage, will be created by PairingManager');
        personResult = null;
      }

      // Import SomeoneModel and ProfileModel dynamically to avoid TypeScript resolution issues
      const { default: SomeoneModel } = await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js');
      const { default: ProfileModel } = await import('@refinio/one.models/lib/models/Leute/ProfileModel.js');

      // Check if Someone already exists to avoid duplicates
      let someone = await this.leuteModel.getSomeone(remotePersonId);
      
      if (someone) {
        console.log('✅ Someone already exists, skipping creation');
      } else {
        console.log('Creating new Profile and Someone...');
        
        // Create Profile first, then Someone - following ONE object relationship pattern
        const profileModel = await ProfileModel.constructWithNewProfile(remotePersonId);
        console.log('✅ Profile created:', profileModel.idHash);
        
        // Create Someone using the correct parameters: (personId, profileIdHash)
        someone = await SomeoneModel.constructWithNewSomeone(
          remotePersonId,
          profileModel.idHash
        );
        console.log('✅ Someone created:', someone.idHash);
      }

      // Add Someone to contacts if not already added
      const contactsList = await this.leuteModel.contacts();
      const isAlreadyContact = contactsList.some(contact => contact.person === remotePersonId);
      
      if (!isAlreadyContact) {
        await this.leuteModel.addSomeoneElse(someone.idHash);
        console.log('✅ Someone added to contacts');
      } else {
        console.log('✅ Someone already in contacts');
      }

      // Create one-to-one topic for messaging  
      try {
        console.log('Creating one-to-one topic for messaging...');
        
        // Get the app model to access TopicModel
        const { ModelService } = await import('../../services/ModelService');
        const appModel = ModelService.getModel();
        
        if (appModel?.topicModel) {
          // Get my Person ID
          const myPersonId = await this.leuteModel.me().then(me => me?.mainIdentity());
          
          if (myPersonId) {
            // Create one-to-one topic between me and the new contact
            const topic = await appModel.topicModel.createOneToOneTopic(myPersonId, remotePersonId);
            console.log('✅ One-to-one topic created:', topic.id);
            
            // Send welcome message to verify channel persistence and readiness
            try {
              await appModel.topicModel.postToChannel(topic.id, {
                author: myPersonId,
                message: 'Welcome! Connection established successfully. 🎉',
                timestamp: Date.now()
              });
              console.log('✅ Welcome message sent to topic');
            } catch (welcomeError) {
              console.warn('⚠️ Welcome message failed (non-critical):', welcomeError);
              // Non-critical error - topic creation succeeded, message can be sent later
            }
          }
        }
      } catch (topicError) {
        console.warn('⚠️ Topic creation failed (non-critical):', topicError);
        // Non-critical error - contact was created successfully, topic can be created later
      }
      
      console.log('✅ Contact creation completed successfully');

    } catch (error) {
      console.error('❌ Contact creation failed:', error);
      throw error;
    }
  }

  /**
   * Parses an invitation URL into its components
   */
  private parseInvitationUrl(url: string): {
    personId: SHA256IdHash<Person>;
    instanceId: SHA256IdHash<Instance>;
    token: string;
  } | null {
    try {
      const parsedUrl = new URL(url);
      
      if (parsedUrl.protocol !== 'one:' || parsedUrl.pathname !== '//invite') {
        return null;
      }

      const personId = parsedUrl.searchParams.get('person');
      const instanceId = parsedUrl.searchParams.get('instance'); 
      const token = parsedUrl.searchParams.get('token');

      if (!personId || !instanceId || !token) {
        return null;
      }

      return {
        personId: personId as SHA256IdHash<Person>,
        instanceId: instanceId as SHA256IdHash<Instance>,
        token
      };
    } catch {
      return null;
    }
  }

  /**
   * Generates a random token for invitations
   */
  private generateInvitationToken(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Buffer.from(array).toString('hex');
  }

  /**
   * Extract invitation data from URL hash fragment
   * Works with both direct hash access and URL string parsing
   * 
   * @param url Optional URL string to parse. If not provided, uses React Native Linking to get current URL
   * @returns Parsed invitation object or null
   */
  static extractInvitationFromHash(url?: string): any | null {
    try {
      let hashData: string | null = null;
      
      if (url) {
        // Extract hash from provided URL string
        const hashIndex = url.indexOf('#');
        if (hashIndex !== -1) {
          hashData = url.substring(hashIndex + 1);
  }
      } else {
        // For React Native, we'll use the URL that was passed to the app
        // This should be handled at the app level, not here
        console.warn('[InviteManager] extractInvitationFromHash called without URL - this should be passed from the URL handler');
        return null;
      }
      
      if (!hashData) {
        console.log('[InviteManager] No hash data found in URL');
        return null;
      }
      
      console.log('[InviteManager] Found hash data, attempting to decode...');
      
      // Decode and parse the hash data
      const decodedData = decodeURIComponent(hashData);
      const invitation = JSON.parse(decodedData);
      
      console.log('[InviteManager] Successfully extracted invitation from hash:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url
      });
      
      return invitation;
      
    } catch (error) {
      console.warn('Failed to extract invitation from hash:', error);
      return null;
      }
  }

  /**
   * Extract invitation data from URL string - convenience method
   * 
   * @param url URL string containing invitation data in hash
   * @returns Parsed invitation object or null
   */
  static extractInvitationFromUrl(url: string): any | null {
    return InviteManager.extractInvitationFromHash(url);
  }

  /**
   * Connect to someone using an invitation
   * This uses the PairingManager to establish a connection
   * 
   * @param invitation Invitation object containing connection parameters
   * @returns Promise<boolean> - True if connection was initiated successfully
   */
  async connectUsingInvitation(invitation: any): Promise<boolean> {
    try {
      console.log('[InviteManager] Connecting using invitation:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url
      });
      
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available');
      }
      
      // Get the app model to access PairingManager
      const { ModelService } = await import('../../services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel?.connections?.pairing) {
        throw new Error('PairingManager not available - app may not be fully initialized');
      }
      
      console.log('[InviteManager] Using PairingManager.connectUsingInvitation...');
      
      // Set up success detection before starting the connection
      let pairingSucceeded = false;
      let pairingError: Error | null = null;
      
      // Listen for pairing success
      const pairingSuccessListener = appModel.connections.pairing.onPairingSuccess.listen(() => {
        console.log('[InviteManager] ✅ Pairing success detected via event');
        pairingSucceeded = true;
      });
      
      try {
        // Attempt the connection
        const result = await appModel.connections.pairing.connectUsingInvitation(invitation);
        console.log('[InviteManager] PairingManager connection result:', result);
        
        // Wait a short time to allow pairing success event to fire
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Clean up listener
        pairingSuccessListener();
        
        // Check if pairing actually succeeded via event
        if (pairingSucceeded) {
          console.log('[InviteManager] ✅ Connection established successfully (detected via pairing success event)');
          return true;
        }
        
        // If we get here, pairing didn't succeed
        throw new Error('PairingManager failed to establish connection');
        
      } catch (connectionError) {
        // Clean up listener
        pairingSuccessListener();
        
        // Check if pairing succeeded despite the error
        if (pairingSucceeded) {
          console.log('[InviteManager] ✅ Connection succeeded despite error (pairing success event fired)');
          return true;
        }
        
        pairingError = connectionError instanceof Error ? connectionError : new Error(String(connectionError));
        throw pairingError;
      }
      
    } catch (error) {
      console.error('[InviteManager] Failed to connect using invitation:', error);
      throw new Error(`Failed to connect using invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Processes an invitation from a URL hash and connects to the peer
   */
  public async processInvitationFromHash(): Promise<boolean> {
    const invitation = InviteManager.extractInvitationFromHash();
    
    if (!invitation) {
      return false;
    }

    try {
      console.log('Processing invitation from URL hash');
      await this.connectUsingInvitation(invitation);
    
      // Clear the hash after successful processing
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      
      return true;
    } catch (error) {
      console.error('Failed to process invitation from hash:', error);
      return false;
    }
  }
  
  /**
   * Generate an invitation URL for this user that others can use to connect
   * This creates a pairing invitation through the PairingManager
   * 
   * @returns Promise<string> - The invitation URL
   */
  async generateInvitationUrl(): Promise<string> {
    try {
      console.log('[InviteManager] Generating invitation via PairingManager...');
      
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available');
      }
      
      // Get the app model to access PairingManager
      const { ModelService } = await import('../../services/ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel?.connections?.pairing) {
        throw new Error('PairingManager not available - app may not be fully initialized');
      }
      
      // Create an invitation using the PairingManager
      const invitation = await appModel.connections.pairing.createInvitation();
      
      if (!invitation) {
        throw new Error('Failed to create invitation via PairingManager');
      }
      
      console.log('[InviteManager] Generated invitation object:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url
      });
      
      // Encode as JSON and then URL encode for the hash fragment
      const jsonData = JSON.stringify(invitation);
      const encodedData = encodeURIComponent(jsonData);
      
      // Create the URL using the configured base URL (edda.one)
      const inviteUrl = `${INVITE_CONFIG.BASE_URL}${INVITE_CONFIG.INVITE_PATH}${INVITE_CONFIG.INVITE_PARAMS}#${encodedData}`;
      
      console.log('[InviteManager] Generated invitation URL:', inviteUrl);
      return inviteUrl;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate invitation URL:', error);
      throw new Error(`Failed to generate invitation: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Generate QR code data for inviting someone
   * This creates our own ContactInvite format for QR codes
   * 
   * @returns Promise<string> - JSON string containing contact invitation data
   */
  async generateQrCodeData(): Promise<string> {
    try {
      console.log('[InviteManager] Generating QR code data...');
      
      // Get our identity
      const myIdentity = await this.leuteModel.myMainIdentity();
      const myProfile = await this.leuteModel.getMyProfile();
      
      // Create the QR code invitation data
      const qrData: ContactInviteData = {
        $type$: 'ContactInvite',
        identity: myIdentity,
        displayName: myProfile?.name || 'Unknown User',
        appId: 'lama.one'
      };
      
      const jsonData = JSON.stringify(qrData);
      console.log('[InviteManager] Generated QR code data');
      return jsonData;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate QR code data:', error);
      throw new Error(`Failed to generate QR code: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  /**
   * Generate a Person object for sharing identity (for legacy QR code compatibility)
   * This creates a Person object that can be serialized and shared
   * 
   * @returns Promise<Person> - Person object representing this user
   */
  async generatePersonObject(): Promise<Person> {
    try {
      const myProfile = await this.leuteModel.getMyProfile();
      const email = myProfile?.email || `user_${Date.now()}@lama.one`;
      
      const person: Person = {
        $type$: 'Person',
        email: email
      };
      
      // Store the person object
      await storeUnversionedObject(person);
      
      return person;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate person object:', error);
      throw new Error(`Failed to create person object: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
} 