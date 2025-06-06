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
import { enableInvitationDebugging, disableInvitationDebugging } from '../../initialization/index';
import { Model } from '@refinio/one.models/lib/models/Model';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine';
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
export class InviteManager implements Model {
  public state: StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">;
  public onUpdated: OEvent<() => void>;

  private appModel!: AppModel;
  private leuteModel!: LeuteModel;

  constructor() {
    // Create the StateMachine
    this.state = new StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">();
    
    // Set up states and transitions
    this.state.addState('Uninitialised');
    this.state.addState('Initialised');
    this.state.setInitialState('Uninitialised');
    this.state.addEvent('init');
    this.state.addEvent('shutdown');
    this.state.addTransition('init', 'Uninitialised', 'Initialised');
    this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');
    
    this.onUpdated = new OEvent<() => void>();
  }

  async init(): Promise<void> {
    this.state.assertCurrentState("Uninitialised");
    this.state.triggerEvent("init");
  }

  async shutdown(): Promise<void> {
    this.state.assertCurrentState("Initialised");
    this.state.triggerEvent("shutdown");
  }

  setAppModel(appModel: AppModel): void {
    this.appModel = appModel;
  }

  setLeuteModel(leuteModel: LeuteModel): void {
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
      enableInvitationDebugging();
      console.log('[🚀 WEBSOCKET] Enabling connection debugging for invitation acceptance...');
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
      
      // CRITICAL: Log all keys during ACCEPTANCE (working direction: edda→lama)
      console.log('[InviteManager] 🔑 INVITATION ACCEPTANCE KEY ANALYSIS:');
      try {
        // Get our identity/instance ID  
        const me = await this.leuteModel.me();
        const identities = me.identities();
        console.log('  - Number of identities:', identities.length);
        
        if (identities.length > 0) {
          const identity = identities[0];
          const { uint8arrayToHexString } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
          const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
          
          console.log('  - 🔑 OUR IDENTITY ID:', identity.toString().substring(0, 16) + '...');
          
          // Get our crypto API
          const cryptoApi = await createCryptoApiFromDefaultKeys(identity);
          console.log('  - ✅ Crypto API created successfully');
          
          // Log our keys (the ones we'll use for discovery)
          let ourPublicKeyHex = '';
          if (cryptoApi.publicEncryptionKey) {
            ourPublicKeyHex = uint8arrayToHexString(cryptoApi.publicEncryptionKey);
            console.log('  - 🔑 OUR PUBLIC ENCRYPTION KEY (for discovery):');
            console.log('    - Hex:', ourPublicKeyHex);
            console.log('    - First 32 chars:', ourPublicKeyHex.substring(0, 32) + '...');
          }
          
          // Log the invitation's public key (from edda.one)
          if (invitation.publicKey) {
            console.log('  - 🔑 INVITATION PUBLIC KEY (from edda.one):');
            console.log('    - Hex:', invitation.publicKey);
            console.log('    - First 32 chars:', invitation.publicKey.substring(0, 32) + '...');
            
            // CRITICAL: Check if the invitation's key matches any of our keys
            const invitationMatchesOurKey = invitation.publicKey === ourPublicKeyHex;
            console.log('  - 🎯 KEY MATCH CHECK:');
            console.log('    - Invitation key matches our key:', invitationMatchesOurKey ? '✅ YES' : '❌ NO');
            console.log('    - This tells us if edda.one is advertising the same key we use');
          }
          
          // Check if we have access to CommServer module
          try {
            const commModule = (appModel.connections as any)?.communicationModule;
            if (commModule && commModule.cryptoApi && commModule.cryptoApi.publicEncryptionKey) {
              const commPublicKeyHex = uint8arrayToHexString(commModule.cryptoApi.publicEncryptionKey);
              console.log('  - 🔑 OUR COMMSERVER MODULE PUBLIC KEY:');
              console.log('    - Hex:', commPublicKeyHex);
              console.log('    - First 32 chars:', commPublicKeyHex.substring(0, 32) + '...');
              
              // CRITICAL: Compare our keys
              const ourKeysMatch = ourPublicKeyHex === commPublicKeyHex;
              console.log('  - 🎯 OUR KEY CONSISTENCY CHECK:');
              console.log('    - Identity key matches CommServer key:', ourKeysMatch ? '✅ YES' : '❌ NO');
              
              // Check if invitation key matches our CommServer key
              if (invitation.publicKey) {
                const invitationMatchesCommKey = invitation.publicKey === commPublicKeyHex;
                console.log('    - Invitation key matches our CommServer key:', invitationMatchesCommKey ? '✅ YES' : '❌ NO');
              }
            } else {
              console.log('  - ⚠️  No CommServer module crypto API available');
            }
          } catch (commError) {
            console.log('  - ⚠️  Could not access CommServer module:', commError);
          }
          
          console.log('  - 🔑 INVITATION TOKEN:', invitation.token ? 'Present' : 'Missing');
          console.log('  - 🔑 INVITATION URL:', invitation.url);
          
        } else {
          console.log('  - ❌ No identities found');
        }
      } catch (keyError) {
        console.log('  - ❌ Error analyzing keys:', keyError);
      }
      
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
      
      const connectionsInfo = appModel.connections.connectionsInfo();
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
   * Generate a secure invitation URL using one.core's secure crypto operations
   * 
   * This method follows the security principle of never exposing private keys to JavaScript.
   * Instead, it uses one.core's CryptoApi which provides secure operations while keeping
   * private keys protected in the secure keychain.
   */
  async generateInvitationUrl(): Promise<string> {
    try {
      console.log('[InviteManager] Generating invitation via PairingManager...');
      console.log('[InviteManager] 🎯 Creating invitation using one.leute pattern...');
      
      // Verify LeuteModel is available
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available - InviteManager may not be properly initialized');
      }
      
      console.log('[InviteManager] ✅ LeuteModel available, proceeding with invitation creation');

      // Get our identity using the secure pattern from one.leute
      console.log('[InviteManager] 🔑 Getting main identity from LeuteModel...');
      const myPersonIdForInvitation = await this.leuteModel.myMainIdentity();
      console.log('[InviteManager] 🔑 Our person ID:', myPersonIdForInvitation.toString().substring(0, 16) + '...');

      // Verify we have secure crypto operations available (without exposing private keys)
      console.log('[InviteManager] 🔐 Verifying secure crypto operations...');
      try {
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
        const cryptoApi = await createCryptoApiFromDefaultKeys(myPersonIdForInvitation);
        
        if (!cryptoApi) {
          throw new Error('Failed to create secure crypto API - keychain may be locked');
        }

        // Verify crypto operations work (this proves private keys are accessible securely)
        if (!cryptoApi.publicEncryptionKey || !cryptoApi.publicSignKey) {
          throw new Error('Crypto API missing required public keys');
        }

        console.log('[InviteManager] ✅ Secure crypto operations verified');
        console.log('[InviteManager] 🔑 Public encryption key available:', !!cryptoApi.publicEncryptionKey);
        console.log('[InviteManager] 🔑 Public sign key available:', !!cryptoApi.publicSignKey);

        // Test that we can perform crypto operations (without exposing private keys)
        try {
          const testData = new Uint8Array([1, 2, 3, 4]);
          const signature = cryptoApi.sign(testData);
          console.log('[InviteManager] ✅ Crypto operations test successful, signature length:', signature.length);
        } catch (cryptoTestError) {
          console.warn('[InviteManager] ⚠️ Crypto operations test failed:', cryptoTestError);
          throw new Error('Crypto operations not working properly');
        }

      } catch (cryptoError) {
        console.error('[InviteManager] ❌ Secure crypto operations verification failed:', cryptoError);
        throw new Error(`Crypto verification failed: ${cryptoError instanceof Error ? cryptoError.message : String(cryptoError)}`);
      }

      // Pre-invitation checks
      console.log('[InviteManager] 🔍 Pre-invitation checks:');
      console.log('  - ConnectionsModel online:', this.appModel.connections?.onlineState || false);
      console.log('  - Total connections:', this.appModel.connections?.connectionsInfo().length || 0);

      // Create invitation using the secure pattern (private keys stay in keychain)
      console.log('[InviteManager] 🎯 Creating invitation with explicit person ID...');
      const invitation = await this.appModel.connections.pairing.createInvitation(myPersonIdForInvitation);

      if (!invitation) {
        throw new Error('PairingManager.createInvitation returned null/undefined');
      }

      console.log('[InviteManager] ✅ Invitation created successfully');
      console.log('[InviteManager] 📋 Invitation type:', typeof invitation);
      console.log('[InviteManager] 📋 Invitation keys:', Object.keys(invitation));

      // Convert invitation to URL format using the correct edda.one format
      const invitationUrl = `${INVITE_CONFIG.BASE_URL}${INVITE_CONFIG.INVITE_PATH}${INVITE_CONFIG.INVITE_PARAMS}#${encodeURIComponent(JSON.stringify(invitation))}`;
      console.log('[InviteManager] 🔗 Generated invitation URL length:', invitationUrl.length);

      return invitationUrl;

    } catch (error) {
      console.error('[InviteManager] Failed to generate invitation URL:', error);
      throw new Error(`Failed to create invitation: ${error instanceof Error ? error.message : String(error)}`);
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
      const me = await this.leuteModel.me();
      const myProfile = await me.mainProfile();
      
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
      const me = await this.leuteModel.me();
      const myProfile = await me.mainProfile();
      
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
      const me = await this.leuteModel.me();
      const myProfile = await me.mainProfile();
      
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
      
      // TODO: Store the person object properly
      // await storeVersionedObject(person);
      
      return person;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate person object:', error);
      throw new Error(`Failed to create person object: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
} 