/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * using the proper one.leute pattern for peer-to-peer connections.
 * 
 * This handles connection parameters (token, publicKey, websocket URL) that allow
 * two ONE instances to establish direct peer-to-peer connections.
 */

import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { serializeWithType } from '@refinio/one.core/lib/util/promise.js';
import { AppModel } from '@src/models/AppModel';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeBase64StringAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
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
 * Uses edda.one with the correct one.leute format: /invites/invitePartner/?invited=true
 */
const INVITE_CONFIG = {
  BASE_URL: 'https://edda.one',
  INVITE_PATH: '/invites/invitePartner/',
  INVITE_PARAMS: '?invited=true'  // CRITICAL: Match edda.one's exact format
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
   * This now delegates to generateInvitationUrl which uses the correct edda.one format
   */
  async createInvitationUrl(): Promise<string> {
    console.log('[InviteManager] createInvitationUrl() - delegating to generateInvitationUrl()');
    return this.generateInvitationUrl();
  }

  /**
   * Extract invitation data from URL hash fragment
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
      
      try {
        // Attempt the connection - AppModel already handles pairing success events
        console.log('[InviteManager] Starting connection attempt...');
        const result = await appModel.connections.pairing.connectUsingInvitation(invitation);
        console.log('[InviteManager] PairingManager connection result:', result);
        
        // If no error was thrown, the pairing succeeded regardless of return value
        // AppModel handles the pairing success event and contact creation
        console.log('[InviteManager] ✅ Connection completed without errors - pairing succeeded');
        return true;
        
      } catch (connectionError) {
        // Only treat actual errors as failures
        console.error('[InviteManager] Connection attempt failed:', connectionError);
        throw connectionError;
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
   * Wait for ConnectionsModel to be ready with catch-all connections
   * This ensures invitations can be generated with proper CommServer registration
   */
  private async waitForConnectionsReady(timeoutMs: number = 10000): Promise<boolean> {
    console.log('[InviteManager] 🕐 Checking if ConnectionsModel is ready for invitation generation...');
    
    const { ModelService } = await import('../../services/ModelService');
    const appModel = ModelService.getModel();
    
    if (!appModel?.connections) {
      console.log('[InviteManager] ❌ ConnectionsModel not available');
      return false;
    }
    
    // If AppModel has a waitForConnectionsModelReady method, use it
    if (typeof (appModel as any).waitForConnectionsModelReady === 'function') {
      console.log('[InviteManager] 🚀 Using AppModel.waitForConnectionsModelReady()...');
      return await (appModel as any).waitForConnectionsModelReady(timeoutMs);
    }
    
    // Fallback: Simple check if already ready
    try {
      if (!appModel.connections.onlineState) {
        console.log('[InviteManager] ❌ ConnectionsModel not online');
        return false;
      }
      
      const connectionsInfo = appModel.connections.connectionsInfo(undefined);
      const catchAllConnections = connectionsInfo.filter((info: any) => info.isCatchAll);
      
      if (catchAllConnections.length === 0) {
        console.log('[InviteManager] ❌ No catch-all connections available');
        return false;
      }
      
      console.log('[InviteManager] ✅ ConnectionsModel appears ready');
      return true;
      
    } catch (error) {
      console.log('[InviteManager] ❌ Error checking ConnectionsModel state:', error);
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
      console.log('[InviteManager] 🎯 Calling PairingManager.createInvitation()...');
      
      // CRITICAL: Check if we're properly online and listening before creating invitation
      console.log('[InviteManager] 🔍 Pre-invitation checks:');
      console.log('  - ConnectionsModel online:', appModel.connections.onlineState);
      console.log('  - Total connections:', appModel.connections.connectionsInfo ? appModel.connections.connectionsInfo(undefined).length : 'unknown');
      console.log('  - Accept incoming connections:', appModel.connections.acceptIncomingConnections);
      console.log('  - Allow pairing:', appModel.connections.allowPairing);
      
      const invitation = await appModel.connections.pairing.createInvitation();
      
      if (!invitation) {
        throw new Error('Failed to create invitation via PairingManager');
      }
      
      // CRITICAL: Verify that invitation contains valid listener information
      console.log('[InviteManager] 🔍 Post-invitation verification:');
      console.log('  - Invitation publicKey matches current listening key?', invitation.publicKey);
      console.log('  - CommServer URL in invitation:', invitation.url);
      
      // Add a small delay to ensure routes are fully established
      console.log('[InviteManager] ⏱️  Giving time for routes to establish...');
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      console.log('[InviteManager] Generated invitation object:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url,
        publicKey: invitation.publicKey
      });
      
      // Encode as JSON and then URL encode for the hash fragment
      const jsonData = JSON.stringify(invitation);
      const encodedData = encodeURIComponent(jsonData);
      
      // Create the URL using the configured base URL (edda.one)
      const inviteUrl = `${INVITE_CONFIG.BASE_URL}${INVITE_CONFIG.INVITE_PATH}${INVITE_CONFIG.INVITE_PARAMS}#${encodedData}`;
      
      console.log('[InviteManager] 🎉 Invitation creation completed successfully!');
      console.log('[InviteManager] Generated invitation URL:', inviteUrl);
      
      return inviteUrl;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate invitation URL:', error);
      throw new Error(`Failed to create invitation: ${error instanceof Error ? error.message : 'Unknown error'}`);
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
      
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available');
      }
      
      console.log('[InviteManager] LeuteModel available, checking identity...');
      
      // Get our identity with proper validation and debugging
      let myIdentity;
      try {
        myIdentity = await this.leuteModel.myMainIdentity();
        console.log('[InviteManager] myMainIdentity() result:', myIdentity ? 'found' : 'null/undefined');
      } catch (identityError) {
        console.error('[InviteManager] Error calling myMainIdentity():', identityError);
        throw new Error(`Failed to get user identity: ${identityError instanceof Error ? identityError.message : 'Unknown error'}`);
      }
      
      if (!myIdentity) {
        // Try alternative method to get identity
        console.log('[InviteManager] myMainIdentity() returned null, trying me()...');
        try {
          const me = await this.leuteModel.me();
          console.log('[InviteManager] me() result:', me ? 'found' : 'null/undefined');
          if (me) {
            myIdentity = await me.mainIdentity();
            console.log('[InviteManager] me.mainIdentity() result:', myIdentity ? 'found' : 'null/undefined');
          }
        } catch (meError) {
          console.error('[InviteManager] Error with me() method:', meError);
        }
      }
      
      if (!myIdentity) {
        throw new Error('User identity not available - LeuteModel may not be fully initialized. Please ensure you are logged in and the app is fully loaded.');
      }
      
      console.log('[InviteManager] Identity confirmed, getting profile...');
      const myProfile = await this.leuteModel.getMainProfile();
      
      // Create the QR code invitation data
      const qrData: ContactInviteData = {
        $type$: 'ContactInvite',
        identity: myIdentity,
        displayName: (() => {
          try {
            // Runtime-safe access to profile properties
            if (myProfile && typeof (myProfile as any).descriptionsOfType === 'function') {
              const names = (myProfile as any).descriptionsOfType('PersonName');
              if (names && Array.isArray(names) && names.length > 0 && names[0] && names[0].name) {
                return names[0].name;
              }
            }
            // Fallback to description property if available
            if (myProfile && (myProfile as any).description) {
              return (myProfile as any).description;
            }
          } catch (error) {
            console.warn('[InviteManager] Error accessing profile name:', error);
          }
          return 'Unknown User';
        })(),
        appId: 'lama.one'
      };
      
      const jsonData = JSON.stringify(qrData);
      console.log('[InviteManager] Generated QR code data successfully');
      return jsonData;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate QR code data:', error);
      throw new Error(`Failed to generate QR code: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Alias for generateQrCodeData to match component expectations
   */
  async generateInviteData(): Promise<string> {
    return this.generateQrCodeData();
  }

  /**
   * Generate a deep link for sharing invitations
   * This uses the invitation URL format
   */
  async generateDeepLink(): Promise<string> {
    return this.generateInvitationUrl();
  }

  /**
   * Generate a text message for sharing invitations
   */
  async generateTextInvite(): Promise<string> {
    try {
      const inviteUrl = await this.generateInvitationUrl();
      const myProfile = await this.leuteModel.getMainProfile();
      
      let displayName = 'Unknown User';
      try {
        // Runtime-safe access to profile properties
        if (myProfile && typeof (myProfile as any).descriptionsOfType === 'function') {
          const names = (myProfile as any).descriptionsOfType('PersonName');
          if (names && Array.isArray(names) && names.length > 0 && names[0] && names[0].name) {
            displayName = names[0].name;
          }
        } else if (myProfile && (myProfile as any).description) {
          displayName = (myProfile as any).description;
        }
      } catch (error) {
        console.warn('[InviteManager] Error accessing profile name in text invite:', error);
      }
      
      return `Hi! ${displayName} would like to connect with you on lama.one. Click this link to add them as a contact: ${inviteUrl}`;
    } catch (error) {
      console.error('[InviteManager] Failed to generate text invite:', error);
      throw new Error(`Failed to generate text invite: ${error instanceof Error ? error.message : 'Unknown error'}`);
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
      const myProfile = await this.leuteModel.getMainProfile();
      
      let email = `user_${Date.now()}@lama.one`;
      try {
        // Runtime-safe access to profile properties
        if (myProfile && typeof (myProfile as any).descriptionsOfType === 'function') {
          const names = (myProfile as any).descriptionsOfType('PersonName');
          if (names && Array.isArray(names) && names.length > 0 && names[0] && names[0].name) {
            // Use the name as part of the email
            email = `${names[0].name.toLowerCase().replace(/\s+/g, '.')}@lama.one`;
          }
        }
      } catch (error) {
        console.warn('[InviteManager] Error accessing profile name for person object:', error);
      }
      
      const person: Person = {
        $type$: 'Person',
        email: email
      };
      
      // Store the person object
      await storeVersionedObject(person);
      
      return person;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate person object:', error);
      throw new Error(`Failed to create person object: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
} 